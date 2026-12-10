import { describe, expect, it } from 'vitest';
import { evaluateUnderwriting } from '../engine';
import { buildOfficialExamFacts } from '../examReport';
import {
  buildReviewedTerms,
  describeAutoOutcome,
  getAutoTerms,
  summarizeMatchedTerms,
  toReviewTermsInput,
} from '../policyTerms';
import { buildUnderwritingCaseRecord } from '../reportContract';
import { getSeedRules, SEED_PRODUCTS } from '../seedData';
import type { CustomerFacts, UnderwritingCaseRecord } from '../types';

function buildCase(facts: Partial<CustomerFacts>): UnderwritingCaseRecord {
  const product = SEED_PRODUCTS.find((p) => p.code === 'HEALTH-001')!;
  const full = {
    age: 35,
    gender: '男',
    occupationClass: 2,
    smoking: '否',
    drinking: '否',
    diseases: [],
    rawAnomalies: [],
    treeAnswers: {},
    ...facts,
  } as CustomerFacts;
  return buildUnderwritingCaseRecord({
    caseNo: 'UW-1',
    sessionId: 'S',
    taskId: 'T',
    product,
    facts: full,
    decision: evaluateUnderwriting({
      productType: product.productType,
      facts: full,
      rules: getSeedRules(),
    }),
  });
}

const EMPTY = { extraRate: '', exclusionParts: '', deferMonths: '' };

describe('人工改判：加费、除外与延期条款', () => {
  it('改判后仍能由命中规则还原系统原判', () => {
    const original = buildCase(buildOfficialExamFacts());
    const adjusted = {
      ...original,
      finalConclusion: '延期承保',
      extraRateInfo: '-',
      exclusionParts: '-',
      deferMonthsInfo: '6个月',
    };
    expect(getAutoTerms(adjusted)).toEqual({
      extraRateInfo: original.extraRateInfo,
      exclusionParts: original.exclusionParts,
      deferMonthsInfo: original.deferMonthsInfo,
    });
    expect(describeAutoOutcome(adjusted)).toBe(
      '除外责任（加费比例: 15%；除外: 脂肪肝及其并发症）'
    );
  });

  it('不同命中情形下，还原的系统原判与案件留痕一致', () => {
    for (const diseases of [[], ['脂肪肝'], ['甲状腺结节'], ['肺结节'], ['下肢静脉曲张']]) {
      const record = buildCase({ bmi: 29, diseases, diseaseSeverity: '轻度', tiRadsGrade: 4 });
      const { extraRateInfo, exclusionParts, deferMonthsInfo } = record;
      expect(getAutoTerms(record)).toEqual({ extraRateInfo, exclusionParts, deferMonthsInfo });
    }
  });

  it('系统自动判拒保时不带出加费与除外，但命中规则仍完整留痕', () => {
    const record = buildCase({ bmi: 29, diseases: ['甲状腺结节'], tiRadsGrade: 4 });
    expect(record.autoConclusion).toBe('拒保');
    expect(record.matchedRules.map((r) => r.ruleCode)).toEqual(
      expect.arrayContaining(['UW-CC-004', 'UW-CC-007'])
    );
    expect(record.extraRateInfo).toBe('-');
    expect(record.exclusionParts).toBe('-');
    expect(record.deferMonthsInfo).toBe('-');
  });

  it('按自动结论筛选适用条款', () => {
    const base = buildCase({ bmi: 29 }).matchedRules[0];
    const hits = [
      { ...base, conclusion: '加费承保' as const, extraRate: 15 },
      { ...base, conclusion: '除外责任' as const, extraRate: null, exclusionParts: '左肾' },
      { ...base, conclusion: '延期承保' as const, extraRate: null, deferMonths: 6 },
    ];
    const textOf = (conclusion: string) => {
      const { extraRateInfo, exclusionParts, deferMonthsInfo } = summarizeMatchedTerms(hits, conclusion);
      return [extraRateInfo, exclusionParts, deferMonthsInfo];
    };
    expect(textOf('拒保')).toEqual(['-', '-', '-']);
    expect(textOf('延期承保')).toEqual(['-', '-', '6个月']);
    expect(summarizeMatchedTerms(hits, '拒保').extraRateTotal).toBeNull();
    // 除外责任可同时加费；转人工尚未定论，保留全部条款供核保员参考
    expect(summarizeMatchedTerms(hits.slice(0, 2), '除外责任').extraRateInfo).toBe('加费比例: 15%');
    expect(textOf('转人工')).toEqual(['加费比例: 15%', '左肾', '6个月']);
  });

  it('只保留适用于改判结论的条款，其余清空', () => {
    const input = { extraRate: '15', exclusionParts: '脂肪肝及其并发症', deferMonths: '6' };
    expect(buildReviewedTerms('延期承保', input)).toEqual({
      terms: { extraRateInfo: '-', exclusionParts: '-', deferMonthsInfo: '6个月' },
    });
    expect(buildReviewedTerms('加费承保', input)).toEqual({
      terms: {
        extraRateInfo: '加费比例: 15%',
        exclusionParts: '脂肪肝及其并发症',
        deferMonthsInfo: '-',
      },
    });
    for (const conclusion of ['标准体承保', '拒保', '转人工']) {
      expect(buildReviewedTerms(conclusion, input)).toEqual({
        terms: { extraRateInfo: '-', exclusionParts: '-', deferMonthsInfo: '-' },
      });
    }
  });

  it('缺少必填条款或数值不合规时拦截', () => {
    expect(buildReviewedTerms('加费承保', EMPTY)).toHaveProperty('error');
    expect(buildReviewedTerms('除外责任', EMPTY)).toHaveProperty('error');
    expect(buildReviewedTerms('延期承保', EMPTY)).toHaveProperty('error');
    for (const extraRate of ['0', '-5', '501', 'abc']) {
      expect(buildReviewedTerms('加费承保', { ...EMPTY, extraRate })).toHaveProperty('error');
    }
    for (const deferMonths of ['0', '1.5', '121']) {
      expect(buildReviewedTerms('延期承保', { ...EMPTY, deferMonths })).toHaveProperty('error');
    }
    expect(buildReviewedTerms('除外责任', { ...EMPTY, exclusionParts: '左肾' })).toHaveProperty('terms');
  });

  it('已保存的条款能回填到表单，原始规则缺少数值时留空', () => {
    expect(
      toReviewTermsInput({ extraRateInfo: '加费比例: 12.5%', exclusionParts: '左肾', deferMonthsInfo: '6个月' })
    ).toEqual({ extraRate: '12.5', exclusionParts: '左肾', deferMonths: '6' });
    expect(
      toReviewTermsInput({
        extraRateInfo: '加费承保（具体比例以人工复核为准）',
        exclusionParts: '-',
        deferMonthsInfo: '延期承保（具体月数以复核为准）',
      })
    ).toEqual(EMPTY);
  });
});
