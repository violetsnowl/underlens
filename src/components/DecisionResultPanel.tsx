import {
  AlertTriangle,
  BookOpen,
  ClipboardList,
  ExternalLink,
  FileDown,
  RotateCcw,
  ShieldCheck,
  UserCheck,
} from 'lucide-react';
import type { UnderwritingCaseRecord, UnderwritingDecision } from '@/core/types';
import { ConclusionBadge } from './ConclusionBadge';

interface DecisionResultPanelProps {
  decision: UnderwritingDecision;
  savedCase: UnderwritingCaseRecord | null;
  onOpenExport: () => void;
  onBackToEdit: () => void;
  onJumpToAdminCases?: () => void;
}

export function DecisionResultPanel({
  decision,
  savedCase,
  onOpenExport,
  onBackToEdit,
  onJumpToAdminCases,
}: DecisionResultPanelProps) {
  return (
    <div className="space-y-4">
      {/* 1. 核心结论卡 */}
      <div className="bg-white rounded-xl border border-slate-200 overflow-hidden">
        <div className="p-4 border-b border-slate-200 flex flex-wrap items-center justify-between gap-3 bg-[#F8FAFC]">
          <div>
            <div className="text-xs text-slate-500">
              确定性规则引擎预核保参考结论{savedCase ? ` · 编号 ${savedCase.caseNo}` : ''}
            </div>
            <div className="mt-1.5 flex items-center gap-2.5">
              <ConclusionBadge conclusion={decision.finalConclusion} size="lg" />
              {decision.transferToHuman && (
                <span className="inline-flex items-center gap-1 px-2.5 py-1 rounded-md text-xs font-medium bg-indigo-50 text-indigo-800 border border-indigo-200">
                  <UserCheck className="w-3.5 h-3.5" />
                  建议转人工核保
                </span>
              )}
            </div>
          </div>
          <div className="flex items-center gap-2">
            <button
              type="button"
              onClick={onOpenExport}
              className="inline-flex items-center gap-1.5 px-3 py-1.5 rounded-lg text-xs font-medium bg-[#0F4C81] text-white hover:bg-[#0B3B66] transition"
            >
              <FileDown className="w-3.5 h-3.5" />
              导出咨询单 / 附名片
            </button>
            <button
              type="button"
              onClick={onBackToEdit}
              className="inline-flex items-center gap-1 px-2.5 py-1.5 rounded-lg text-xs font-medium border border-slate-300 bg-white text-slate-700 hover:bg-slate-50 transition"
            >
              <RotateCcw className="w-3.5 h-3.5" />
              修订要素
            </button>
          </div>
        </div>

        {/* 关键核保条件汇总 */}
        <div className="p-4 space-y-3 text-xs">
          <div className="grid grid-cols-3 gap-2.5">
            <div className="p-2.5 rounded-lg bg-[#F6F8FA] border border-slate-200">
              <div className="text-slate-500">加费信息</div>
              <div className="mt-0.5 font-semibold text-slate-900 tabular-nums">
                {decision.extraRateInfo}
              </div>
            </div>
            <div className="p-2.5 rounded-lg bg-[#F6F8FA] border border-slate-200">
              <div className="text-slate-500">除外部位</div>
              <div className="mt-0.5 font-semibold text-slate-900">
                {decision.exclusionPartsText}
              </div>
            </div>
            <div className="p-2.5 rounded-lg bg-[#F6F8FA] border border-slate-200">
              <div className="text-slate-500">延期月数</div>
              <div className="mt-0.5 font-semibold text-slate-900 tabular-nums">
                {decision.deferMonthsInfo}
              </div>
            </div>
          </div>

          {/* 转人工原因与未收录异常 */}
          {decision.transferReasons.length > 0 && (
            <div className="p-3 rounded-lg bg-amber-50 border border-amber-200 text-amber-950 space-y-1">
              <div className="flex items-center gap-1.5 font-semibold">
                <AlertTriangle className="w-3.5 h-3.5 text-amber-600 shrink-0" />
                人工核保关注点与未收录临床异常
              </div>
              <ul className="list-disc pl-4 space-y-0.5 text-amber-900">
                {decision.transferReasons.map((r) => (
                  <li key={r}>{r}</li>
                ))}
              </ul>
            </div>
          )}

          {decision.missingInfoHints.length > 0 && (
            <div className="p-3 rounded-lg bg-slate-50 border border-slate-200 text-slate-700 space-y-1">
              <div className="font-medium text-slate-800">缺失信息提示</div>
              <ul className="list-disc pl-4 space-y-0.5">
                {decision.missingInfoHints.map((hint) => (
                  <li key={hint}>{hint}</li>
                ))}
              </ul>
            </div>
          )}

          {/* 命中规则溯源列表 */}
          <div>
            <div className="flex items-center justify-between mb-2">
              <span className="font-semibold text-slate-900 flex items-center gap-1.5">
                <ShieldCheck className="w-3.5 h-3.5 text-[#0F4C81]" />
                命中规则溯源（{decision.matchedRules.length} 条）
              </span>
              {savedCase && onJumpToAdminCases && (
                <button
                  type="button"
                  onClick={onJumpToAdminCases}
                  className="text-[11px] text-[#0F4C81] hover:underline"
                >
                  已留痕入台账 · 去后台复核导出 PDF →
                </button>
              )}
            </div>

            {decision.matchedRules.length === 0 ? (
              <div className="p-3 rounded-lg bg-emerald-50/70 border border-emerald-200 text-emerald-900">
                未触发任何加费、除外、延期或拒保限制规则，当前核心指标满足该产品标准体承保条件。
              </div>
            ) : (
              <div className="space-y-2">
                {decision.matchedRules.map((hit) => (
                  <div
                    key={`${hit.ruleCode}-${hit.ruleName}`}
                    className="p-3 rounded-lg border border-slate-200 bg-white space-y-1.5"
                  >
                    <div className="flex flex-wrap items-center justify-between gap-2">
                      <div className="flex items-center gap-1.5">
                        <span className="font-mono text-[11px] px-1.5 py-0.5 rounded bg-slate-100 text-slate-700">
                          {hit.ruleCode}
                        </span>
                        <span className="font-medium text-slate-900">{hit.ruleName}</span>
                        <span className="text-[10px] px-1.5 py-0.5 rounded bg-sky-50 text-sky-700">
                          {hit.ruleSource === 'disease_tree' ? '精细决策树' : '通用规则库'}
                        </span>
                      </div>
                      <ConclusionBadge conclusion={hit.conclusion} />
                    </div>
                    <p className="text-slate-600 leading-relaxed">{hit.description}</p>
                    <div className="text-[11px] text-slate-500">
                      命中要素：<span className="text-slate-800">{hit.hitFacts.join('；')}</span>
                    </div>
                  </div>
                ))}
              </div>
            )}
          </div>

          {/* 强制免责声明 */}
          <div className="pt-2 border-t border-slate-200 text-[11px] text-slate-500 leading-relaxed">
            <strong>合规免责声明：</strong>
            {decision.disclaimer}
          </div>
        </div>
      </div>

      {/* 2. 医学科普卡片（对接业务课件 Slide 31） */}
      {decision.popCards.length > 0 && (
        <div className="bg-white rounded-xl border border-slate-200 p-4 space-y-3">
          <div className="flex items-center gap-2">
            <BookOpen className="w-4 h-4 text-[#0F4C81]" />
            <h4 className="text-sm font-semibold text-slate-900">
              相关健康异常医学科普（含权威出处）
            </h4>
          </div>
          <div className="space-y-3">
            {decision.popCards.map((card) => (
              <div
                key={card.diseaseName}
                className="p-3 rounded-lg bg-[#F8FAFC] border border-slate-200 space-y-1.5 text-xs"
              >
                <div className="flex items-center justify-between gap-2">
                  <span className="font-semibold text-slate-900">{card.diseaseName}</span>
                  <span className="text-[11px] text-slate-500">{card.category}</span>
                </div>
                <p className="text-slate-700 leading-relaxed">{card.summary}</p>
                <div className="pt-1 flex flex-wrap items-center gap-x-3 gap-y-1 text-[11px] text-slate-500">
                  <span>参考来源：{card.authoritySource}</span>
                  {card.authorityUrl && (
                    <a
                      href={card.authorityUrl}
                      target="_blank"
                      rel="noreferrer"
                      className="inline-flex items-center gap-0.5 text-[#0F4C81] hover:underline"
                    >
                      查看出处
                      <ExternalLink className="w-3 h-3" />
                    </a>
                  )}
                  <span>数据更新：{card.updatedAt}</span>
                </div>
              </div>
            ))}
          </div>
        </div>
      )}

      {/* 3. 正式投保所需核保资料清单 + 缺失影响提示 */}
      {decision.requiredDocsSummary.length > 0 && (
        <div className="bg-white rounded-xl border border-slate-200 p-4 space-y-3">
          <div className="flex items-center gap-2">
            <ClipboardList className="w-4 h-4 text-teal-700" />
            <h4 className="text-sm font-semibold text-slate-900">
              正式投保所需核保资料清单与完整性提示
            </h4>
          </div>
          <div className="space-y-3 text-xs">
            {decision.requiredDocsSummary.map((item) => (
              <div
                key={item.disease}
                className="p-3 rounded-lg border border-slate-200 space-y-1.5"
              >
                <div className="font-semibold text-slate-900">{item.disease}</div>
                <ul className="list-disc pl-4 space-y-0.5 text-slate-700">
                  {item.docs.map((doc) => (
                    <li key={doc}>{doc}</li>
                  ))}
                </ul>
                {item.missingImpact && (
                  <div className="mt-1.5 p-2 rounded bg-amber-50/70 text-amber-900 text-[11px] leading-relaxed">
                    <strong>资料不全影响：</strong>
                    {item.missingImpact}
                  </div>
                )}
              </div>
            ))}
          </div>
        </div>
      )}
    </div>
  );
}
