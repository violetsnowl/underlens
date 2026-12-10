import type { MatchedRuleDetail, UnderwritingCaseRecord } from './types';

/** 写入案件与报告的三项承保条款文本，空值统一为「-」 */
export interface PolicyTermsText {
  extraRateInfo: string;
  exclusionParts: string;
  deferMonthsInfo: string;
}

export interface MatchedTermsSummary extends PolicyTermsText {
  extraRateTotal: number | null;
  exclusionPartsList: string[];
  deferMonthsMax: number | null;
}

const EMPTY_TERMS: PolicyTermsText = {
  extraRateInfo: '-',
  exclusionParts: '-',
  deferMonthsInfo: '-',
};

function formatExtraRate(rate: number): string {
  return `加费比例: ${rate}%`;
}

function formatDeferMonths(months: number): string {
  return `${months}个月`;
}

/**
 * 按命中规则汇总加费、除外与延期条款（规则引擎出具自动结论，以及复核时还原系统原判共用）。
 * 拒保不附带任何条款，延期承保只附带延期月数；未计入的规则仍保留在命中明细中。
 */
export function summarizeMatchedTerms(
  matchedRules: MatchedRuleDetail[],
  conclusion: string
): MatchedTermsSummary {
  let extraRateTotal: number | null = null;
  let deferMonthsMax: number | null = null;
  const exclusions = new Set<string>();
  const applicable = matchedRules.filter((hit) => {
    if (conclusion === '拒保') return false;
    if (conclusion === '延期承保') return hit.conclusion === '延期承保';
    return true;
  });

  for (const hit of applicable) {
    if (hit.conclusion === '加费承保' && hit.extraRate !== null && hit.extraRate > 0) {
      extraRateTotal = (extraRateTotal ?? 0) + hit.extraRate;
    }
    if (hit.conclusion === '除外责任' && hit.exclusionParts.trim()) {
      exclusions.add(hit.exclusionParts.trim());
    }
    if (hit.conclusion === '延期承保' && hit.deferMonths !== null) {
      deferMonthsMax = Math.max(deferMonthsMax ?? 0, hit.deferMonths);
    }
  }

  const exclusionPartsList = Array.from(exclusions);
  let extraRateInfo = '-';
  if (extraRateTotal !== null) {
    extraRateInfo = formatExtraRate(extraRateTotal);
  } else if (applicable.some((r) => r.conclusion === '加费承保')) {
    extraRateInfo = '加费承保（具体比例以人工复核为准）';
  }
  let deferMonthsInfo = '-';
  if (deferMonthsMax !== null) {
    deferMonthsInfo = formatDeferMonths(deferMonthsMax);
  } else if (conclusion === '延期承保') {
    deferMonthsInfo = '延期承保（具体月数以复核为准）';
  }

  return {
    extraRateTotal,
    exclusionPartsList,
    deferMonthsMax,
    extraRateInfo,
    exclusionParts: exclusionPartsList.join('；') || '-',
    deferMonthsInfo,
  };
}

/** 系统原判的条款（人工改判会覆盖案件上的条款文本，原判始终可由命中规则还原） */
export function getAutoTerms(record: UnderwritingCaseRecord): PolicyTermsText {
  const { extraRateInfo, exclusionParts, deferMonthsInfo } = summarizeMatchedTerms(
    record.matchedRules,
    record.autoConclusion
  );
  return { extraRateInfo, exclusionParts, deferMonthsInfo };
}

/** 将条款拼成一行短文本，全部为空时返回空字符串 */
export function formatTermsLine(terms: PolicyTermsText): string {
  return [
    terms.extraRateInfo !== '-' ? terms.extraRateInfo : null,
    terms.exclusionParts !== '-' ? `除外: ${terms.exclusionParts}` : null,
    terms.deferMonthsInfo !== '-' ? `延期: ${terms.deferMonthsInfo}` : null,
  ]
    .filter(Boolean)
    .join('；');
}

/** 系统原判摘要，如「除外责任（加费比例: 15%；除外: 脂肪肝及其并发症）」 */
export function describeAutoOutcome(record: UnderwritingCaseRecord): string {
  const line = formatTermsLine(getAutoTerms(record));
  return line ? `${record.autoConclusion}（${line}）` : record.autoConclusion;
}

/** 复核表单中的条款输入值 */
export interface ReviewTermsInput {
  extraRate: string;
  exclusionParts: string;
  deferMonths: string;
}

type TermRequirement = 'required' | 'optional';

/** 各核保结论可填写的条款；未列出的条款不适用，保存时一律清为「-」 */
export const REVIEW_TERM_FIELDS: Record<
  string,
  Partial<Record<keyof ReviewTermsInput, TermRequirement>>
> = {
  加费承保: { extraRate: 'required', exclusionParts: 'optional' },
  除外责任: { exclusionParts: 'required', extraRate: 'optional' },
  延期承保: { deferMonths: 'required' },
};

export function toReviewTermsInput(terms: PolicyTermsText): ReviewTermsInput {
  return {
    extraRate: /(\d+(?:\.\d+)?)\s*%/.exec(terms.extraRateInfo)?.[1] ?? '',
    exclusionParts: terms.exclusionParts === '-' ? '' : terms.exclusionParts,
    deferMonths: /^(\d+)\s*个月$/.exec(terms.deferMonthsInfo)?.[1] ?? '',
  };
}

/**
 * 校验并生成人工调整后的条款；填写不合规时返回错误说明
 */
export function buildReviewedTerms(
  conclusion: string,
  input: ReviewTermsInput
): { terms: PolicyTermsText } | { error: string } {
  const fields = REVIEW_TERM_FIELDS[conclusion] ?? {};
  const terms: PolicyTermsText = { ...EMPTY_TERMS };

  if (fields.extraRate) {
    const raw = input.extraRate.trim();
    if (raw) {
      const rate = Number(raw);
      if (!(rate > 0 && rate <= 500)) return { error: '加费比例须为大于 0 且不超过 500 的数字' };
      terms.extraRateInfo = formatExtraRate(rate);
    } else if (fields.extraRate === 'required') {
      return { error: '改判为加费承保时，请填写加费比例' };
    }
  }

  if (fields.exclusionParts) {
    const raw = input.exclusionParts.trim();
    if (raw && raw !== '-') {
      terms.exclusionParts = raw;
    } else if (fields.exclusionParts === 'required') {
      return { error: '改判为除外责任时，请填写除外部位' };
    }
  }

  if (fields.deferMonths) {
    const raw = input.deferMonths.trim();
    if (!raw) return { error: '改判为延期承保时，请填写延期月数' };
    const months = Number(raw);
    if (!(Number.isInteger(months) && months >= 1 && months <= 120)) {
      return { error: '延期月数须为 1 至 120 的整数' };
    }
    terms.deferMonthsInfo = formatDeferMonths(months);
  }

  return { terms };
}
