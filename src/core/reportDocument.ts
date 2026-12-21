import { describeAutoOutcome } from './policyTerms';
import { formatHitEvidence } from './reportContract';
import type { UnderwritingCaseRecord } from './types';

/**
 * 核保审核报告的内容结构与白底黑灰原样式。网页预览与导出的 HTML 共用同一份结构，保证两边一致。
 * 前两节严格 1:1 对应《核保结论报告模版.pdf》的 17 个主表字段与 4 列规则详情；其后是审核补充内容，没有内容的整节不出现。
 */
export type ReportSection =
  | {
      kind: 'grid';
      title: string;
      /** 两列一组：[标签, 内容] 占整行，[标签, 内容, 标签, 内容] 占半行 */
      rows: Array<[string, string] | [string, string, string, string]>;
    }
  | { kind: 'table'; title: string; columns: Array<{ title: string; width: number }>; rows: string[][] };

function orDash(val?: string | null): string {
  return (val ?? '').trim() || '-';
}

function numbered(lines: string[]): string {
  return lines.length > 1 ? lines.map((l, i) => `${i + 1}. ${l}`).join('\n') : lines.join('');
}

/** 没有命中规则不等于标准体：还有需要人工判断的事项时要写清楚 */
function noRuleRow(record: UnderwritingCaseRecord): string[] {
  if (record.autoConclusion !== '转人工') {
    return ['-', '标准体承保（未命中限制规则）', '当前采集的核保要素未触发任何加费、除外、延期或拒保限制规则。', '-'];
  }
  const reasons = record.audit?.transferItems.map((t) => t.text) ?? [
    `存在规则库未收录的临床异常（${record.unmatchedAnomalies.join('、')}）`,
  ];
  return ['-', '转人工（没有可直接适用的规则）', `${reasons.join('；')}。`, '-'];
}

export interface ReportRenderOptions {
  includeSignoff: boolean;
  /** 是否附上审核补充（风险点、缺失信息与转人工原因、问答摘要、信息修改与补充资料记录），默认 true */
  includeAudit?: boolean;
}

/** 案件是否包含可展示的审核补充内容（用于决定是否显示勾选开关） */
export function hasAuditSupplements(record: UnderwritingCaseRecord): boolean {
  const audit = record.audit;
  if (!audit) return false;
  return (
    audit.riskPoints.length > 0 ||
    audit.missingItems.length > 0 ||
    audit.transferItems.length > 0 ||
    audit.qaSummary.length > 0 ||
    (audit.revisions ?? []).length > 0 ||
    (audit.exchanges ?? []).some((e) => !e.withdrawnAt) ||
    record.transferToHuman
  );
}

export function buildReportSections(
  record: UnderwritingCaseRecord,
  options: ReportRenderOptions
): ReportSection[] {
  const audit = options.includeAudit === false ? undefined : record.audit;
  const sections: ReportSection[] = [
    {
      kind: 'grid',
      title: '核保详情',
      rows: [
        ['结论编号', record.caseNo, '核保结论', record.finalConclusion],
        ['用户姓名', orDash(record.customerName), '手机号', orDash(record.customerPhoneMasked)],
        ['咨询产品', record.productName, '产品编码', record.productCode],
        ['会话ID', record.sessionId, '任务ID', record.taskId],
        ['核保要素', orDash(record.factsSummary)],
        ['除外部位', orDash(record.exclusionParts)],
        ['加费信息', orDash(record.extraRateInfo)],
        ['延期月数', orDash(record.deferMonthsInfo), '是否转人工', record.transferToHuman ? '是' : '否'],
        ['工单号', orDash(record.workOrderNo), '创建时间', record.createdAt],
        ['核保规则', orDash(record.matchedRuleCodes)],
        ['免责声明', record.disclaimer],
      ],
    },
    {
      kind: 'table',
      title: '核保规则详情',
      columns: [
        { title: '规则ID', width: 16 },
        { title: '规则名称', width: 24 },
        { title: '核保描述', width: 36 },
        { title: '命中要素', width: 24 },
      ],
      rows:
        record.matchedRules.length > 0
          ? record.matchedRules.map((r) => [r.ruleCode, r.ruleName, r.description, formatHitEvidence(r)])
          : [noRuleRow(record)],
    },
  ];

  if (audit && audit.riskPoints.length > 0) {
    sections.push({
      kind: 'table',
      title: '风险点标注',
      columns: [
        { title: '疾病或异常指标', width: 21 },
        { title: '客户实际数据', width: 23 },
        { title: '命中规则', width: 15 },
        { title: record.reviewStatus === '人工调整' ? '处理结果（系统原判）' : '处理结果', width: 30 },
        { title: '状态', width: 11 },
      ],
      rows: audit.riskPoints.map((p) => [
        p.subject,
        p.data.join('，') || '-',
        p.ruleCodes.join('、') || '-',
        p.note ? `${p.outcome}；${p.note}` : p.outcome,
        p.status,
      ]),
    });
  } else if (audit) {
    // 没有风险点也要写明，审核人员才知道是查过了，不是漏了
    sections.push({
      kind: 'grid',
      title: '风险点标注',
      rows: [['标注结果', '客户告知的信息中，没有需要标注的疾病或异常指标。']],
    });
  }

  const reasons = audit?.transferItems.map((t) => t.text) ?? [];
  const pending: Array<[string, string]> = [];
  if (audit && audit.missingItems.length > 0) pending.push(['缺失信息', audit.missingItems.join('；')]);
  if (record.transferToHuman) {
    pending.push(['转人工原因', numbered(reasons) || '由复核核保员设为转人工，见复核意见。']);
  } else if (reasons.length > 0) {
    pending.push(['系统提示', `${numbered(reasons)}\n复核核保员已取消转人工，见复核意见。`]);
  }
  if (audit && pending.length > 0) {
    // 只有一项时标题已经说明，行标签不再重复
    const only = pending.length === 1 ? pending[0][0] : null;
    sections.push({
      kind: 'grid',
      title: only ?? '缺失信息与转人工原因',
      rows: only ? [[only === '缺失信息' ? '缺失项目' : '具体说明', pending[0][1]]] : pending,
    });
  }

  if (audit && audit.qaSummary.length > 0) {
    sections.push({
      kind: 'table',
      title: '问答摘要',
      columns: [
        { title: '问题', width: 25 },
        { title: '客户回答', width: 31 },
        { title: '采集到的信息', width: 44 },
      ],
      rows: audit.qaSummary.map((q) => [q.question, q.answer, q.collected.join('，')]),
    });
  }

  const revisions = audit?.revisions ?? [];
  if (revisions.length > 0) {
    sections.push({
      kind: 'table',
      title: '客户信息修改记录',
      columns: [
        { title: '时间与修改人', width: 21 },
        { title: '修改内容', width: 37 },
        { title: '修改原因', width: 20 },
        { title: '结论变化', width: 22 },
      ],
      rows: revisions.map((r) => [
        `${r.at}\n${r.by}`,
        r.changes.map((c) => `${c.label}: ${c.before} → ${c.after}`).join('\n') || '没有改动，按现行规则重新核保',
        r.reason || '-',
        r.conclusionBefore === r.conclusionAfter ? `${r.conclusionAfter}（不变）` : `${r.conclusionBefore} → ${r.conclusionAfter}`,
      ]),
    });
  }

  const exchanges = audit?.exchanges?.filter((e) => !e.withdrawnAt) ?? [];
  if (exchanges.length > 0) {
    sections.push({
      kind: 'table',
      title: '补充资料记录',
      columns: [
        { title: '核保员要求', width: 20 },
        { title: '请客户补充', width: 30 },
        { title: '客户答复', width: 32 },
        { title: '处理', width: 18 },
      ],
      rows: exchanges.map((e) => [
        `${e.askedAt}\n${e.by}`,
        [...e.items, e.note].filter(Boolean).join('\n'),
        e.reply
          ? [
              e.reply.at,
              ...e.items.map((item, i) => (e.reply!.answers[i] ? `${item}: ${e.reply!.answers[i]}` : '')),
              e.reply.note,
              e.reply.reports.length > 0 ? `识别了《${e.reply.reports.join('》《')}》` : '',
            ]
              .filter(Boolean)
              .join('\n')
          : '还没有答复',
        e.reply ? (e.reply.changed > 0 ? `改了 ${e.reply.changed} 项，已重新核保` : '核保信息没有变') : '-',
      ]),
    });
  }

  if (options.includeSignoff && record.reviewStatus !== '待复核') {
    sections.push({
      kind: 'grid',
      title: '人工复核签注',
      rows: [
        ['复核状态', record.reviewStatus, '复核核保员', orDash(record.reviewerName)],
        ...(record.reviewStatus === '人工调整'
          ? ([['系统原判', describeAutoOutcome(record)]] as Array<[string, string]>)
          : []),
        ['复核意见', orDash(record.reviewNote)],
      ],
    });
  }
  return sections;
}

/** 行数少的小节整体不跨页；长表允许在行与行之间分页，避免整块挪到下一页留下大片空白 */
export function keepsTogether(section: ReportSection): boolean {
  return section.rows.length <= 4;
}

function escapeHtml(raw: string): string {
  return raw.replace(/&/g, '&amp;').replace(/</g, '&lt;').replace(/>/g, '&gt;').replace(/"/g, '&quot;');
}

const cell = (text: string) => escapeHtml(text).replace(/\n/g, '<br>');

/** 可独立打开、打印为 A4 的 HTML 归档（白底黑灰表格，1:1 对齐官方模板） */
export function renderReportHtml(record: UnderwritingCaseRecord, options: ReportRenderOptions): string {
  const body = buildReportSections(record, options)
    .map((s) => {
      const table =
        s.kind === 'grid'
          ? `<table><colgroup><col style="width:16%"><col style="width:34%"><col style="width:16%"><col style="width:34%"></colgroup><tbody>${s.rows
              .map((r) =>
                r.length === 2
                  ? `<tr><td class="lbl">${cell(r[0])}</td><td colspan="3">${cell(r[1])}</td></tr>`
                  : `<tr><td class="lbl">${cell(r[0])}</td><td>${cell(r[1])}</td><td class="lbl">${cell(r[2])}</td><td>${cell(r[3])}</td></tr>`
              )
              .join('')}</tbody></table>`
          : `<table><colgroup>${s.columns.map((c) => `<col style="width:${c.width}%">`).join('')}</colgroup><thead><tr>${s.columns
              .map((c) => `<th>${cell(c.title)}</th>`)
              .join('')}</tr></thead><tbody>${s.rows
              .map((r) => `<tr>${r.map((v) => `<td>${cell(v)}</td>`).join('')}</tr>`)
              .join('')}</tbody></table>`;
      return `<section${keepsTogether(s) ? ' class="keep"' : ''}><h2>${cell(s.title)}</h2>${table}</section>`;
    })
    .join('\n');

  return `<!doctype html>
<html lang="zh-CN">
<head>
<meta charset="utf-8" />
<title>核保结论报告-${escapeHtml(record.caseNo)}</title>
<style>
  @page { size: A4; margin: 14mm; }
  body { font-family: "Microsoft YaHei", "PingFang SC", "SimSun", sans-serif; color: #171717; margin: 0 auto; max-width: 794px; padding: 28px 36px; background: #fff; font-size: 13px; line-height: 1.6; -webkit-print-color-adjust: exact; print-color-adjust: exact; }
  h1 { text-align: center; font-size: 22px; font-weight: 700; margin: 0 0 24px; letter-spacing: 1px; color: #171717; }
  h2 { font-size: 15px; font-weight: 700; margin: 22px 0 10px; break-after: avoid; color: #171717; }
  table { width: 100%; border-collapse: collapse; table-layout: fixed; }
  th, td { border: 1px solid #a3a3a3; padding: 8px 10px; text-align: left; vertical-align: top; overflow-wrap: anywhere; }
  th { background: #f5f5f5; font-weight: 700; text-align: center; }
  td.lbl { font-weight: 700; background: #fafafa; }
  thead { display: table-header-group; }
  tr, .keep { break-inside: avoid; }
  @media print {
    body { max-width: none; padding: 0; font-size: 12px; line-height: 1.5; }
    h1 { margin-bottom: 12px; }
    h2 { margin: 12px 0 6px; }
    th, td { padding: 4px 8px; }
  }
</style>
</head>
<body>
<h1>核保结论报告</h1>
${body}
</body>
</html>`;
}
