import { useState } from 'react';
import { Download, Printer, X } from 'lucide-react';
import { describeAutoOutcome } from '@/core/policyTerms';
import type { UnderwritingCaseRecord } from '@/core/types';

interface UnderwritingReportModalProps {
  open: boolean;
  record: UnderwritingCaseRecord;
  onClose: () => void;
}

function orDash(val?: string | null): string {
  const s = (val ?? '').trim();
  return s ? s : '-';
}

function escapeHtml(raw: string): string {
  return raw
    .replace(/&/g, '&amp;')
    .replace(/</g, '&lt;')
    .replace(/>/g, '&gt;')
    .replace(/"/g, '&quot;');
}

export function UnderwritingReportModal({
  open,
  record,
  onClose,
}: UnderwritingReportModalProps) {
  const [includeManualSignoff, setIncludeManualSignoff] = useState(
    record.reviewStatus !== '待复核'
  );

  if (!open) return null;

  const handleDownloadStandaloneHtml = () => {
    const ruleRowsHtml =
      record.matchedRules.length > 0
        ? record.matchedRules
            .map(
              (r) =>
                `<tr><td>${escapeHtml(r.ruleCode)}</td><td>${escapeHtml(r.ruleName)}</td><td>${escapeHtml(r.description)}</td><td>${escapeHtml(r.hitFacts.join('，') || '-')}</td></tr>`
            )
            .join('')
        : `<tr><td>-</td><td>标准体承保（未命中限制规则）</td><td>当前采集核保要素未触发加费、除外、延期或拒保限制规则。</td><td>-</td></tr>`;

    const signoffHtml =
      includeManualSignoff && record.reviewStatus !== '待复核'
        ? `<div class="sec">人工复核签注</div><table><tr><td class="lbl">复核状态</td><td>${escapeHtml(record.reviewStatus)}</td><td class="lbl">复核核保员</td><td>${escapeHtml(orDash(record.reviewerName))}</td></tr>${record.reviewStatus === '人工调整' ? `<tr><td class="lbl">系统原判</td><td colspan="3">${escapeHtml(describeAutoOutcome(record))}</td></tr>` : ''}<tr><td class="lbl">复核意见</td><td colspan="3">${escapeHtml(orDash(record.reviewNote))}</td></tr></table>`
        : '';

    const html = `<!doctype html>
<html lang="zh-CN">
<head>
<meta charset="utf-8" />
<title>核保结论报告-${escapeHtml(record.caseNo)}</title>
<style>
  @page { size: A4; margin: 16mm; }
  body { font-family: "Microsoft YaHei", "SimSun", "PingFang SC", sans-serif; color: #111827; margin: 0; padding: 28px 36px; background: #fff; font-size: 13px; line-height: 1.6; }
  h1 { text-align: center; font-size: 22px; font-weight: 700; margin: 0 0 24px 0; letter-spacing: 1px; }
  .sec { font-size: 15px; font-weight: 700; margin: 22px 0 10px 0; }
  table { width: 100%; border-collapse: collapse; table-layout: fixed; }
  th, td { border: 1px solid #9ca3af; padding: 8px 10px; text-align: left; vertical-align: top; word-break: break-word; }
  th { background: #f3f4f6; font-weight: 700; text-align: center; }
  td.lbl { width: 15%; font-weight: 700; background: #fafafa; }
</style>
</head>
<body>
  <h1>核保结论报告</h1>
  <div class="sec">核保详情</div>
  <table>
    <tr><td class="lbl">结论编号</td><td>${escapeHtml(record.caseNo)}</td><td class="lbl">核保结论</td><td>${escapeHtml(record.finalConclusion)}</td></tr>
    <tr><td class="lbl">用户姓名</td><td>${escapeHtml(orDash(record.customerName))}</td><td class="lbl">手机号</td><td>${escapeHtml(orDash(record.customerPhoneMasked))}</td></tr>
    <tr><td class="lbl">咨询产品</td><td>${escapeHtml(record.productName)}</td><td class="lbl">产品编码</td><td>${escapeHtml(record.productCode)}</td></tr>
    <tr><td class="lbl">会话ID</td><td>${escapeHtml(record.sessionId)}</td><td class="lbl">任务ID</td><td>${escapeHtml(record.taskId)}</td></tr>
    <tr><td class="lbl">核保要素</td><td colspan="3">${escapeHtml(orDash(record.factsSummary))}</td></tr>
    <tr><td class="lbl">除外部位</td><td colspan="3">${escapeHtml(orDash(record.exclusionParts))}</td></tr>
    <tr><td class="lbl">加费信息</td><td colspan="3">${escapeHtml(orDash(record.extraRateInfo))}</td></tr>
    <tr><td class="lbl">延期月数</td><td>${escapeHtml(orDash(record.deferMonthsInfo))}</td><td class="lbl">是否转人工</td><td>${record.transferToHuman ? '是' : '否'}</td></tr>
    <tr><td class="lbl">工单号</td><td>${escapeHtml(orDash(record.workOrderNo))}</td><td class="lbl">创建时间</td><td>${escapeHtml(record.createdAt)}</td></tr>
    <tr><td class="lbl">核保规则</td><td colspan="3">${escapeHtml(orDash(record.matchedRuleCodes))}</td></tr>
    <tr><td class="lbl">免责声明</td><td colspan="3">${escapeHtml(record.disclaimer)}</td></tr>
  </table>
  <div class="sec">核保规则详情</div>
  <table>
    <thead>
      <tr><th style="width:16%">规则ID</th><th style="width:24%">规则名称</th><th style="width:36%">核保描述</th><th style="width:24%">命中要素</th></tr>
    </thead>
    <tbody>${ruleRowsHtml}</tbody>
  </table>
  ${signoffHtml}
</body>
</html>`;

    const blob = new Blob([html], { type: 'text/html;charset=utf-8' });
    const url = URL.createObjectURL(blob);
    const a = document.createElement('a');
    a.href = url;
    a.download = `核保结论报告-${record.productCode}-${record.finalConclusion}-${record.caseNo}.html`;
    a.click();
    URL.revokeObjectURL(url);
  };

  return (
    <div
      className="fixed inset-0 z-50 bg-slate-950/45 flex items-center justify-center p-4"
      onClick={(e) => {
        if (e.target === e.currentTarget) onClose();
      }}
    >
      <div className="bg-white rounded-xl border border-slate-200 w-full max-w-4xl max-h-[92vh] flex flex-col overflow-hidden">
        {/* 操作顶栏（打印时自动隐藏） */}
        <div className="px-5 py-3.5 border-b border-slate-200 flex flex-wrap items-center justify-between gap-3 bg-[#F8FAFC] no-print">
          <div>
            <h3 className="text-sm font-semibold text-slate-900">
              标准核保结论报告预览（1:1 对齐《核保结论报告模版.pdf》17+4 字段规范）
            </h3>
            <p className="text-xs text-slate-500 mt-0.5">
              点击「打印 / 导出矢量 PDF」可在系统打印对话框选择“另存为 PDF”，输出清晰可选中的 A4 标准报告
            </p>
          </div>
          <div className="flex items-center gap-2">
            {record.reviewStatus !== '待复核' && (
              <label className="inline-flex items-center gap-1.5 text-xs text-slate-700 mr-2 cursor-pointer">
                <input
                  type="checkbox"
                  checked={includeManualSignoff}
                  onChange={(e) => setIncludeManualSignoff(e.target.checked)}
                />
                附人工复核签注
              </label>
            )}
            <button
              type="button"
              onClick={handleDownloadStandaloneHtml}
              className="inline-flex items-center gap-1.5 px-3 py-1.5 rounded-md text-xs border border-slate-300 bg-white text-slate-700 hover:bg-slate-50"
            >
              <Download className="w-3.5 h-3.5" />
              导出 HTML 归档
            </button>
            <button
              type="button"
              onClick={() => window.print()}
              className="inline-flex items-center gap-1.5 px-3.5 py-1.5 rounded-md text-xs font-medium bg-[#0F4C81] text-white hover:bg-[#0B3B66]"
            >
              <Printer className="w-3.5 h-3.5" />
              打印 / 导出矢量 PDF
            </button>
            <button
              type="button"
              onClick={onClose}
              className="p-1.5 rounded-md text-slate-500 hover:bg-slate-200/70"
              aria-label="关闭预览"
            >
              <X className="w-4 h-4" />
            </button>
          </div>
        </div>

        {/* 1:1 复刻 A4 标准公文报表纸张 */}
        <div className="flex-1 overflow-y-auto bg-slate-100 p-6">
          <article
            className="print-report-sheet bg-white mx-auto max-w-[794px] min-h-[1000px] px-10 py-10 border border-slate-300 text-[#111827] text-[13px] leading-relaxed"
          >
            <h1 className="text-center text-[22px] font-bold tracking-wide mb-7">
              核保结论报告
            </h1>

            {/* 主表：核保详情（精确 17 个字段） */}
            <h2 className="text-[15px] font-bold mb-2.5">核保详情</h2>
            <table className="w-full border-collapse table-fixed border border-slate-400">
              <colgroup>
                <col className="w-[16%]" />
                <col className="w-[34%]" />
                <col className="w-[16%]" />
                <col className="w-[34%]" />
              </colgroup>
              <tbody>
                <tr>
                  <td className="border border-slate-400 px-2.5 py-2 font-bold bg-slate-50">结论编号</td>
                  <td className="border border-slate-400 px-2.5 py-2 tabular-nums">{record.caseNo}</td>
                  <td className="border border-slate-400 px-2.5 py-2 font-bold bg-slate-50">核保结论</td>
                  <td className="border border-slate-400 px-2.5 py-2 font-medium">{record.finalConclusion}</td>
                </tr>
                <tr>
                  <td className="border border-slate-400 px-2.5 py-2 font-bold bg-slate-50">用户姓名</td>
                  <td className="border border-slate-400 px-2.5 py-2">{orDash(record.customerName)}</td>
                  <td className="border border-slate-400 px-2.5 py-2 font-bold bg-slate-50">手机号</td>
                  <td className="border border-slate-400 px-2.5 py-2 tabular-nums">{orDash(record.customerPhoneMasked)}</td>
                </tr>
                <tr>
                  <td className="border border-slate-400 px-2.5 py-2 font-bold bg-slate-50">咨询产品</td>
                  <td className="border border-slate-400 px-2.5 py-2">{record.productName}</td>
                  <td className="border border-slate-400 px-2.5 py-2 font-bold bg-slate-50">产品编码</td>
                  <td className="border border-slate-400 px-2.5 py-2 font-mono text-xs">{record.productCode}</td>
                </tr>
                <tr>
                  <td className="border border-slate-400 px-2.5 py-2 font-bold bg-slate-50">会话ID</td>
                  <td className="border border-slate-400 px-2.5 py-2 font-mono text-xs">{record.sessionId}</td>
                  <td className="border border-slate-400 px-2.5 py-2 font-bold bg-slate-50">任务ID</td>
                  <td className="border border-slate-400 px-2.5 py-2 font-mono text-xs">{record.taskId}</td>
                </tr>
                <tr>
                  <td className="border border-slate-400 px-2.5 py-2 font-bold bg-slate-50">核保要素</td>
                  <td colSpan={3} className="border border-slate-400 px-2.5 py-2 break-words">
                    {orDash(record.factsSummary)}
                  </td>
                </tr>
                <tr>
                  <td className="border border-slate-400 px-2.5 py-2 font-bold bg-slate-50">除外部位</td>
                  <td colSpan={3} className="border border-slate-400 px-2.5 py-2">
                    {orDash(record.exclusionParts)}
                  </td>
                </tr>
                <tr>
                  <td className="border border-slate-400 px-2.5 py-2 font-bold bg-slate-50">加费信息</td>
                  <td colSpan={3} className="border border-slate-400 px-2.5 py-2">
                    {orDash(record.extraRateInfo)}
                  </td>
                </tr>
                <tr>
                  <td className="border border-slate-400 px-2.5 py-2 font-bold bg-slate-50">延期月数</td>
                  <td className="border border-slate-400 px-2.5 py-2">{orDash(record.deferMonthsInfo)}</td>
                  <td className="border border-slate-400 px-2.5 py-2 font-bold bg-slate-50">是否转人工</td>
                  <td className="border border-slate-400 px-2.5 py-2">
                    {record.transferToHuman ? '是' : '否'}
                  </td>
                </tr>
                <tr>
                  <td className="border border-slate-400 px-2.5 py-2 font-bold bg-slate-50">工单号</td>
                  <td className="border border-slate-400 px-2.5 py-2 font-mono text-xs">{orDash(record.workOrderNo)}</td>
                  <td className="border border-slate-400 px-2.5 py-2 font-bold bg-slate-50">创建时间</td>
                  <td className="border border-slate-400 px-2.5 py-2 tabular-nums">{record.createdAt}</td>
                </tr>
                <tr>
                  <td className="border border-slate-400 px-2.5 py-2 font-bold bg-slate-50">核保规则</td>
                  <td colSpan={3} className="border border-slate-400 px-2.5 py-2 font-mono text-xs break-words">
                    {orDash(record.matchedRuleCodes)}
                  </td>
                </tr>
                <tr>
                  <td className="border border-slate-400 px-2.5 py-2 font-bold bg-slate-50">免责声明</td>
                  <td colSpan={3} className="border border-slate-400 px-2.5 py-2">
                    {record.disclaimer}
                  </td>
                </tr>
              </tbody>
            </table>

            {/* 子表：核保规则详情（精确 4 列） */}
            <h2 className="text-[15px] font-bold mt-7 mb-2.5">核保规则详情</h2>
            <table className="w-full border-collapse table-fixed border border-slate-400">
              <thead>
                <tr className="bg-slate-100">
                  <th className="w-[16%] border border-slate-400 px-2.5 py-2 text-center font-bold">规则ID</th>
                  <th className="w-[24%] border border-slate-400 px-2.5 py-2 text-center font-bold">规则名称</th>
                  <th className="w-[36%] border border-slate-400 px-2.5 py-2 text-center font-bold">核保描述</th>
                  <th className="w-[24%] border border-slate-400 px-2.5 py-2 text-center font-bold">命中要素</th>
                </tr>
              </thead>
              <tbody>
                {record.matchedRules.length === 0 ? (
                  <tr>
                    <td className="border border-slate-400 px-2.5 py-2 text-center">-</td>
                    <td className="border border-slate-400 px-2.5 py-2">标准体承保（未命中限制规则）</td>
                    <td className="border border-slate-400 px-2.5 py-2">
                      当前采集的核保要素未触发任何加费、除外、延期或拒保限制规则。
                    </td>
                    <td className="border border-slate-400 px-2.5 py-2 text-center">-</td>
                  </tr>
                ) : (
                  record.matchedRules.map((hit) => (
                    <tr key={`${hit.ruleCode}-${hit.ruleName}`}>
                      <td className="border border-slate-400 px-2.5 py-2 font-mono text-xs break-all">
                        {hit.ruleCode}
                      </td>
                      <td className="border border-slate-400 px-2.5 py-2 break-words">
                        {hit.ruleName}
                      </td>
                      <td className="border border-slate-400 px-2.5 py-2 break-words">
                        {hit.description}
                      </td>
                      <td className="border border-slate-400 px-2.5 py-2 break-words">
                        {hit.hitFacts.length > 0 ? hit.hitFacts.join('，') : '-'}
                      </td>
                    </tr>
                  ))
                )}
              </tbody>
            </table>

            {/* 可选：人工复核签注附表 */}
            {includeManualSignoff && record.reviewStatus !== '待复核' && (
              <>
                <h2 className="text-[15px] font-bold mt-7 mb-2.5">人工复核签注</h2>
                <table className="w-full border-collapse table-fixed border border-slate-400">
                  <colgroup>
                    <col className="w-[16%]" />
                    <col className="w-[34%]" />
                    <col className="w-[16%]" />
                    <col className="w-[34%]" />
                  </colgroup>
                  <tbody>
                    <tr>
                      <td className="border border-slate-400 px-2.5 py-2 font-bold bg-slate-50">复核状态</td>
                      <td className="border border-slate-400 px-2.5 py-2">{record.reviewStatus}</td>
                      <td className="border border-slate-400 px-2.5 py-2 font-bold bg-slate-50">复核核保员</td>
                      <td className="border border-slate-400 px-2.5 py-2">{orDash(record.reviewerName)}</td>
                    </tr>
                    {record.reviewStatus === '人工调整' && (
                      <tr>
                        <td className="border border-slate-400 px-2.5 py-2 font-bold bg-slate-50">系统原判</td>
                        <td colSpan={3} className="border border-slate-400 px-2.5 py-2">
                          {describeAutoOutcome(record)}
                        </td>
                      </tr>
                    )}
                    <tr>
                      <td className="border border-slate-400 px-2.5 py-2 font-bold bg-slate-50">核保复核意见</td>
                      <td colSpan={3} className="border border-slate-400 px-2.5 py-2">
                        {orDash(record.reviewNote)}
                      </td>
                    </tr>
                  </tbody>
                </table>
              </>
            )}
          </article>
        </div>
      </div>
    </div>
  );
}
