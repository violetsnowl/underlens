import { useState } from 'react';
import {
  buildReportSections,
  hasAuditSupplements,
  keepsTogether,
  renderReportHtml,
  type ReportSection,
} from '@/core/reportDocument';
import type { UnderwritingCaseRecord } from '@/core/types';
import { getConclusionPlate } from '../plate/palettes';
import { PaperActions } from '../ui/PaperActions';
import { PaperDesk } from '../ui/PaperDesk';

interface UnderwritingReportModalProps {
  open: boolean;
  record: UnderwritingCaseRecord;
  onClose: () => void;
}

/** 报告版式严格 1:1 沿用官方白底黑灰模板，不跟随界面字体 */
const REPORT_FONT =
  '"Microsoft YaHei UI", "Microsoft YaHei", "PingFang SC", "Noto Sans SC", system-ui, -apple-system, sans-serif';

const CELL = 'border border-neutral-400 px-2.5 py-2 whitespace-pre-line [overflow-wrap:anywhere]';
const LABEL = `${CELL} font-bold bg-neutral-50`;

function SectionTable({ section }: { section: ReportSection }) {
  return (
    <section className={keepsTogether(section) ? 'print-keep-together' : undefined}>
      <h2 className="mt-7 mb-2.5 text-[15px] font-bold text-neutral-900 first:mt-0">{section.title}</h2>
      {section.kind === 'grid' ? (
        <table className="w-full table-fixed border-collapse border border-neutral-400">
          <colgroup>
            <col className="w-[16%]" />
            <col className="w-[34%]" />
            <col className="w-[16%]" />
            <col className="w-[34%]" />
          </colgroup>
          <tbody>
            {section.rows.map((row) => (
              <tr key={row[0]}>
                <td className={LABEL}>{row[0]}</td>
                <td colSpan={row.length === 2 ? 3 : 1} className={CELL}>
                  {row[1]}
                </td>
                {row.length === 4 && (
                  <>
                    <td className={LABEL}>{row[2]}</td>
                    <td className={CELL}>{row[3]}</td>
                  </>
                )}
              </tr>
            ))}
          </tbody>
        </table>
      ) : (
        <table className="w-full table-fixed border-collapse border border-neutral-400">
          <colgroup>
            {section.columns.map((c) => (
              <col key={c.title} style={{ width: `${c.width}%` }} />
            ))}
          </colgroup>
          <thead>
            <tr className="bg-neutral-100">
              {section.columns.map((c) => (
                <th key={c.title} className="border border-neutral-400 px-2.5 py-2 text-center font-bold">
                  {c.title}
                </th>
              ))}
            </tr>
          </thead>
          <tbody>
            {section.rows.map((row, i) => (
              <tr key={`${row[0]}-${i}`}>
                {row.map((value, j) => (
                  <td key={section.columns[j].title} className={CELL}>
                    {value}
                  </td>
                ))}
              </tr>
            ))}
          </tbody>
        </table>
      )}
    </section>
  );
}

export function UnderwritingReportModal({ open, record, onClose }: UnderwritingReportModalProps) {
  const [includeSignoff, setIncludeSignoff] = useState(record.reviewStatus !== '待复核');
  const [includeAudit, setIncludeAudit] = useState(true);

  if (!open) return null;

  const options = { includeSignoff, includeAudit };
  const showAuditToggle = hasAuditSupplements(record);

  return (
    <PaperDesk
      ground={getConclusionPlate(record.finalConclusion).palette.ground}
      title="核保结论报告"
      note="打印窗口里选「另存为 PDF」，得到的是文字清晰、可选中的 A4 报告。"
      closeText="关闭预览"
      onClose={onClose}
      controls={
        <>
          {(showAuditToggle || record.reviewStatus !== '待复核') && (
            <div className="mt-7 flex flex-col gap-3">
              {showAuditToggle && (
                <label className="flex w-fit items-center gap-3 text-item">
                  <input
                    type="checkbox"
                    className="tick"
                    checked={includeAudit}
                    onChange={(e) => setIncludeAudit(e.target.checked)}
                  />
                  附上审核补充（风险点、缺失项、问答和修改记录）
                </label>
              )}
              {record.reviewStatus !== '待复核' && (
                <label className="flex w-fit items-center gap-3 text-item">
                  <input
                    type="checkbox"
                    className="tick"
                    checked={includeSignoff}
                    onChange={(e) => setIncludeSignoff(e.target.checked)}
                  />
                  附上人工复核签注
                </label>
              )}
            </div>
          )}
          <div className="mt-8 flex flex-col items-start gap-3">
            <PaperActions
              printLabel="打印或导出 PDF"
              file={{
                label: '导出 HTML 归档',
                name: `核保结论报告-${record.productCode}-${record.finalConclusion}-${record.caseNo}.html`,
                render: () => renderReportHtml(record, options),
              }}
            />
          </div>
        </>
      }
    >
      <article
        className="print-report-sheet report-sheet mx-auto max-w-[794px] min-w-[640px] min-h-[1000px] bg-white px-10 py-10 text-[13px] leading-[1.6] text-neutral-900 [font-variant-numeric:normal]"
        style={{ fontFamily: REPORT_FONT }}
      >
        <h1 className="mb-7 text-center text-[22px] font-bold tracking-[1px] text-neutral-900">核保结论报告</h1>
        {buildReportSections(record, options).map((section) => (
          <SectionTable key={section.title} section={section} />
        ))}
      </article>
    </PaperDesk>
  );
}
