import { useEffect, useMemo, useState } from 'react';
import {
  CheckCircle2,
  CircleAlert,
  Eye,
  FileText,
  MessageSquareText,
  Search,
  Trash2,
  UserCheck,
  X,
} from 'lucide-react';
import { filterCases } from '@/core/adminHelpers';
import {
  buildReviewedTerms,
  describeAutoOutcome,
  formatTermsLine,
  getAutoTerms,
  REVIEW_TERM_FIELDS,
  toReviewTermsInput,
  type ReviewTermsInput,
} from '@/core/policyTerms';
import type { CaseReviewUpdate, MessageRecord, UnderwritingCaseRecord } from '@/core/types';
import { repository } from '@/services/repository';
import { ConclusionBadge } from '../ConclusionBadge';
import { UnderwritingReportModal } from './UnderwritingReportModal';

interface CaseReviewViewProps {
  cases: UnderwritingCaseRecord[];
  initialSelectedCaseNo?: string | null;
  onClearInitialCase?: () => void;
  onUpdateReview: (review: CaseReviewUpdate) => Promise<void>;
  onDeleteCase: (caseId: number) => Promise<void>;
}

const TERM_INPUTS: Array<{
  key: keyof ReviewTermsInput;
  label: string;
  placeholder: string;
  numeric: boolean;
}> = [
  { key: 'extraRate', label: '加费比例 (%)', placeholder: '如 20 表示加费 20%', numeric: true },
  { key: 'exclusionParts', label: '除外部位', placeholder: '如：脂肪肝及其并发症', numeric: false },
  { key: 'deferMonths', label: '延期月数', placeholder: '如 6 表示延期 6 个月', numeric: true },
];

const CONCLUSIONS = ['标准体承保', '加费承保', '除外责任', '延期承保', '拒保', '转人工'] as const;

export function CaseReviewView({
  cases,
  initialSelectedCaseNo,
  onClearInitialCase,
  onUpdateReview,
  onDeleteCase,
}: CaseReviewViewProps) {
  const [query, setQuery] = useState('');
  const [conclusion, setConclusion] = useState('全部');
  const [reviewStatus, setReviewStatus] = useState('全部');
  const [transferOnly, setTransferOnly] = useState<'all' | 'yes' | 'no'>('all');

  const [selectedCaseNo, setSelectedCaseNo] = useState<string | null>(
    initialSelectedCaseNo || null
  );
  const [reportCase, setReportCase] = useState<UnderwritingCaseRecord | null>(null);

  const [sessionMessages, setSessionMessages] = useState<MessageRecord[]>([]);
  const [loadingMsgs, setLoadingMsgs] = useState(false);

  // 人工复核表单状态
  const [revStatus, setRevStatus] = useState('已确认');
  const [revConclusion, setRevConclusion] = useState('标准体承保');
  const [revTerms, setRevTerms] = useState<ReviewTermsInput>({
    extraRate: '',
    exclusionParts: '',
    deferMonths: '',
  });
  const [revName, setRevName] = useState('张核保员');
  const [revWorkOrder, setRevWorkOrder] = useState('');
  const [revTransfer, setRevTransfer] = useState(false);
  const [revNote, setRevNote] = useState('');
  const [savingReview, setSavingReview] = useState(false);
  const [reviewFeedback, setReviewFeedback] = useState<{ ok: boolean; text: string } | null>(null);

  useEffect(() => {
    if (initialSelectedCaseNo) {
      setSelectedCaseNo(initialSelectedCaseNo);
      onClearInitialCase?.();
    }
  }, [initialSelectedCaseNo, onClearInitialCase]);

  const filtered = useMemo(
    () => filterCases(cases, { query, conclusion, reviewStatus, transferOnly }),
    [cases, query, conclusion, reviewStatus, transferOnly]
  );

  const selectedCase = useMemo(
    () => cases.find((c) => c.caseNo === selectedCaseNo) || null,
    [cases, selectedCaseNo]
  );

  useEffect(() => {
    if (!selectedCase) return;
    const adjusted =
      selectedCase.finalConclusion !== selectedCase.autoConclusion ||
      formatTermsLine(selectedCase) !== formatTermsLine(getAutoTerms(selectedCase));
    if (adjusted) setRevStatus('人工调整');
    else setRevStatus(selectedCase.reviewStatus === '待复核' ? '已确认' : selectedCase.reviewStatus);
    setRevConclusion(selectedCase.finalConclusion);
    setRevTerms(toReviewTermsInput(selectedCase));
    setRevName(selectedCase.reviewerName || '张核保员');
    setRevWorkOrder(
      selectedCase.workOrderNo && selectedCase.workOrderNo !== '-'
        ? selectedCase.workOrderNo
        : `WO-${selectedCase.caseNo.replace(/^UW-/, '')}`
    );
    setRevTransfer(selectedCase.transferToHuman);
    setRevNote(selectedCase.reviewNote || '');
  }, [selectedCase]);

  // 仅在切换案件时清空提示并重载对话：保存复核会更新案件对象，若跟随其变化，成功提示会被立即清掉
  const selectedSessionId = selectedCase?.sessionId;
  useEffect(() => {
    setReviewFeedback(null);
    if (!selectedSessionId) return;

    setLoadingMsgs(true);
    repository
      .listMessages(selectedSessionId)
      .then(setSessionMessages)
      .catch(() => setSessionMessages([]))
      .finally(() => setLoadingMsgs(false));
  }, [selectedCaseNo, selectedSessionId]);

  // 只有「人工调整」可以偏离系统结论；改选其他状态即恢复系统原判
  const handleStatusChange = (status: string) => {
    setRevStatus(status);
    if (selectedCase && status !== '人工调整') {
      setRevConclusion(selectedCase.autoConclusion);
      setRevTerms(toReviewTermsInput(getAutoTerms(selectedCase)));
    }
  };

  const handleTermChange = (key: keyof ReviewTermsInput, value: string) => {
    setRevTerms((prev) => ({ ...prev, [key]: value }));
    setRevStatus('人工调整');
  };

  const handleSubmitReview = async (e: React.FormEvent) => {
    e.preventDefault();
    if (!selectedCase || selectedCase.id === null || selectedCase.id === undefined) return;

    let terms = getAutoTerms(selectedCase);
    if (revStatus === '人工调整') {
      const built = buildReviewedTerms(revConclusion, revTerms);
      if ('error' in built) {
        setReviewFeedback({ ok: false, text: built.error });
        return;
      }
      terms = built.terms;
    }

    setSavingReview(true);
    try {
      await onUpdateReview({
        caseId: selectedCase.id,
        reviewStatus: revStatus,
        finalConclusion: revStatus === '人工调整' ? revConclusion : selectedCase.autoConclusion,
        ...terms,
        reviewerName: revName.trim() || '张核保员',
        reviewNote: revNote.trim(),
        workOrderNo: revWorkOrder.trim() || '-',
        transferToHuman: revTransfer,
      });
      setReviewFeedback({
        ok: true,
        text: '人工复核意见与工单号已保存至本地 SQLite，并实时同步至标准 PDF 报告。',
      });
    } catch (err) {
      setReviewFeedback({
        ok: false,
        text: `保存失败：${err instanceof Error ? err.message : String(err)}`,
      });
    } finally {
      setSavingReview(false);
    }
  };

  return (
    <div className="space-y-4">
      <div className="flex flex-wrap items-center justify-between gap-3">
        <div>
          <h1 className="text-lg font-semibold text-slate-900">核保结论管理与人工复核台</h1>
          <p className="text-xs text-slate-500 mt-0.5">
            全量留痕台账（共 {cases.length} 条）· 支持案件对话回溯、核保员人工复核改判与 17+4 标准核保结论 PDF 导出
          </p>
        </div>
      </div>

      {/* 检索与过滤条（对齐 Slide 34） */}
      <div className="bg-white border border-slate-200 rounded-lg p-3 flex flex-wrap items-center gap-2.5 text-xs">
        <div className="relative flex-1 min-w-[220px]">
          <Search className="w-3.5 h-3.5 text-slate-400 absolute left-2.5 top-1/2 -translate-y-1/2" />
          <input
            type="text"
            value={query}
            onChange={(e) => setQuery(e.target.value)}
            placeholder="搜索结论编号 / 客户名 / 会话ID / 产品名称 / 命中规则…"
            className="w-full pl-8 pr-3 py-1.5 rounded-md border border-slate-300 focus:outline-none focus:border-[#0F4C81]"
          />
        </div>

        <select
          value={conclusion}
          onChange={(e) => setConclusion(e.target.value)}
          className="px-2.5 py-1.5 rounded-md border border-slate-300 bg-white"
        >
          <option value="全部">全部核保结论</option>
          {CONCLUSIONS.map((c) => (
            <option key={c} value={c}>
              {c}
            </option>
          ))}
        </select>

        <select
          value={reviewStatus}
          onChange={(e) => setReviewStatus(e.target.value)}
          className="px-2.5 py-1.5 rounded-md border border-slate-300 bg-white"
        >
          <option value="全部">全部复核状态</option>
          <option value="待复核">待复核</option>
          <option value="已确认">已确认</option>
          <option value="人工调整">人工调整</option>
        </select>

        <select
          value={transferOnly}
          onChange={(e) => setTransferOnly(e.target.value as 'all' | 'yes' | 'no')}
          className="px-2.5 py-1.5 rounded-md border border-slate-300 bg-white"
        >
          <option value="all">全部转人工状态</option>
          <option value="yes">仅需转人工</option>
          <option value="no">无需转人工</option>
        </select>
      </div>

      {/* 台账主表（对齐 Slide 34） */}
      <div className="bg-white border border-slate-200 rounded-lg overflow-hidden">
        <div className="overflow-x-auto">
          <table className="w-full text-xs text-left">
            <thead className="bg-[#F8FAFC] border-b border-slate-200 text-slate-500">
              <tr>
                <th className="px-3.5 py-2.5 font-medium">结论编号</th>
                <th className="px-3.5 py-2.5 font-medium">用户 / 手机号</th>
                <th className="px-3.5 py-2.5 font-medium">核保结论</th>
                <th className="px-3.5 py-2.5 font-medium">咨询产品</th>
                <th className="px-3.5 py-2.5 font-medium">核保要素摘要</th>
                <th className="px-3.5 py-2.5 font-medium">加费 / 除外 / 延期</th>
                <th className="px-3.5 py-2.5 font-medium">转人工</th>
                <th className="px-3.5 py-2.5 font-medium">复核状态</th>
                <th className="px-3.5 py-2.5 font-medium">创建时间</th>
                <th className="px-3.5 py-2.5 font-medium text-right">操作</th>
              </tr>
            </thead>
            <tbody className="divide-y divide-slate-100 tabular-nums">
              {filtered.length === 0 ? (
                <tr>
                  <td colSpan={10} className="px-4 py-10 text-center text-slate-400">
                    暂无匹配的核保结论台账。在「客户预核保端」完成一次预核保即可生成留痕记录。
                  </td>
                </tr>
              ) : (
                filtered.map((c) => (
                  <tr
                    key={c.caseNo}
                    className={`hover:bg-slate-50/80 ${
                      selectedCaseNo === c.caseNo ? 'bg-sky-50/50' : ''
                    }`}
                  >
                    <td className="px-3.5 py-2.5 font-mono text-slate-700 whitespace-nowrap">
                      {c.caseNo}
                    </td>
                    <td className="px-3.5 py-2.5 whitespace-nowrap">
                      <div className="font-medium text-slate-900">{c.customerName}</div>
                      <div className="text-[11px] text-slate-400">{c.customerPhoneMasked}</div>
                    </td>
                    <td className="px-3.5 py-2.5 whitespace-nowrap">
                      <ConclusionBadge conclusion={c.finalConclusion} />
                      {c.finalConclusion !== c.autoConclusion && (
                        <div className="text-[10px] text-slate-400 mt-0.5">
                          原自动：{c.autoConclusion}
                        </div>
                      )}
                    </td>
                    <td className="px-3.5 py-2.5 whitespace-nowrap text-slate-700">
                      {c.productName}
                      <div className="text-[10px] font-mono text-slate-400">{c.productCode}</div>
                    </td>
                    <td className="px-3.5 py-2.5 max-w-[220px] truncate text-slate-600" title={c.factsSummary}>
                      {c.factsSummary}
                    </td>
                    <td
                      className="px-3.5 py-2.5 max-w-[160px] truncate text-slate-600"
                      title={formatTermsLine(c)}
                    >
                      {formatTermsLine(c) || '-'}
                    </td>
                    <td className="px-3.5 py-2.5 whitespace-nowrap">
                      {c.transferToHuman ? (
                        <span className="px-1.5 py-0.5 rounded bg-indigo-50 text-indigo-700 font-medium">
                          是
                        </span>
                      ) : (
                        <span className="text-slate-400">否</span>
                      )}
                    </td>
                    <td className="px-3.5 py-2.5 whitespace-nowrap">
                      <span
                        className={`px-2 py-0.5 rounded text-[11px] font-medium border ${
                          c.reviewStatus === '待复核'
                            ? 'bg-amber-50 border-amber-200 text-amber-800'
                            : c.reviewStatus === '人工调整'
                              ? 'bg-indigo-50 border-indigo-200 text-indigo-800'
                              : 'bg-emerald-50 border-emerald-200 text-emerald-800'
                        }`}
                      >
                        {c.reviewStatus}
                      </span>
                    </td>
                    <td className="px-3.5 py-2.5 whitespace-nowrap text-slate-500">{c.createdAt}</td>
                    <td className="px-3.5 py-2.5 whitespace-nowrap text-right space-x-2">
                      <button
                        type="button"
                        onClick={() => setSelectedCaseNo(c.caseNo)}
                        className="inline-flex items-center gap-0.5 text-[#0F4C81] hover:underline"
                      >
                        <Eye className="w-3 h-3" />
                        复核详情
                      </button>
                      <button
                        type="button"
                        onClick={() => setReportCase(c)}
                        className="inline-flex items-center gap-0.5 text-teal-700 hover:underline"
                      >
                        <FileText className="w-3 h-3" />
                        导出PDF
                      </button>
                      {c.id !== null && c.id !== undefined && (
                        <button
                          type="button"
                          onClick={() => {
                            if (window.confirm(`确认删除核保记录 ${c.caseNo} 吗？`)) {
                              onDeleteCase(c.id!);
                              if (selectedCaseNo === c.caseNo) setSelectedCaseNo(null);
                            }
                          }}
                          className="inline-flex items-center gap-0.5 text-rose-600 hover:underline"
                        >
                          <Trash2 className="w-3 h-3" />
                        </button>
                      )}
                    </td>
                  </tr>
                ))
              )}
            </tbody>
          </table>
        </div>
      </div>

      {/* 案件详情 + 对话回放 + 人工复核抽屉 */}
      {selectedCase && (
        <div
          className="fixed inset-0 z-40 bg-slate-950/35 flex justify-end"
          onClick={(e) => {
            if (e.target === e.currentTarget) setSelectedCaseNo(null);
          }}
        >
          <div className="w-full max-w-3xl bg-white h-full border-l border-slate-200 flex flex-col">
            <div className="px-6 py-4 border-b border-slate-200 flex items-center justify-between">
              <div>
                <div className="flex items-center gap-2">
                  <h2 className="text-base font-semibold text-slate-900">
                    案件复核详情 · {selectedCase.caseNo}
                  </h2>
                  <ConclusionBadge conclusion={selectedCase.finalConclusion} />
                </div>
                <p className="text-xs text-slate-500 mt-0.5">
                  {selectedCase.productName}（{selectedCase.productCode}）· 会话 {selectedCase.sessionId} · 创建于 {selectedCase.createdAt}
                </p>
              </div>
              <div className="flex items-center gap-2">
                <button
                  type="button"
                  onClick={() => setReportCase(selectedCase)}
                  className="inline-flex items-center gap-1.5 px-3 py-1.5 rounded-md text-xs font-medium bg-[#0F4C81] text-white hover:bg-[#0B3B66]"
                >
                  <FileText className="w-3.5 h-3.5" />
                  预览 / 导出标准 PDF 报告
                </button>
                <button
                  type="button"
                  onClick={() => setSelectedCaseNo(null)}
                  className="p-1.5 rounded-md text-slate-500 hover:bg-slate-100"
                >
                  <X className="w-4 h-4" />
                </button>
              </div>
            </div>

            <div className="flex-1 overflow-y-auto p-6 space-y-5 text-xs">
              {/* 1. 结构化核保要素快照与命中规则 */}
              <section className="border border-slate-200 rounded-lg p-4 space-y-2.5">
                <div className="font-semibold text-slate-900">核保要素快照与自动规则命中</div>
                <div className="p-2.5 rounded bg-[#F8FAFC] border border-slate-200 text-slate-700 leading-relaxed">
                  {selectedCase.factsSummary}
                </div>
                <div className="grid grid-cols-3 gap-2 text-slate-700">
                  <div>加费：{getAutoTerms(selectedCase).extraRateInfo}</div>
                  <div>除外：{getAutoTerms(selectedCase).exclusionParts}</div>
                  <div>延期：{getAutoTerms(selectedCase).deferMonthsInfo}</div>
                </div>
                {selectedCase.matchedRules.length > 0 && (
                  <div className="space-y-1.5 pt-1">
                    {selectedCase.matchedRules.map((hit) => (
                      <div
                        key={`${hit.ruleCode}-${hit.ruleName}`}
                        className="p-2.5 rounded border border-slate-200 bg-white flex flex-wrap justify-between gap-2"
                      >
                        <div>
                          <span className="font-mono text-slate-500 mr-1.5">[{hit.ruleCode}]</span>
                          <span className="font-medium text-slate-900">{hit.ruleName}</span>
                          <div className="text-[11px] text-slate-500 mt-0.5">
                            {hit.description} · 命中：{hit.hitFacts.join('，')}
                          </div>
                        </div>
                        <ConclusionBadge conclusion={hit.conclusion} />
                      </div>
                    ))}
                  </div>
                )}
                {selectedCase.unmatchedAnomalies.length > 0 && (
                  <div className="p-2.5 rounded bg-amber-50 border border-amber-200 text-amber-900">
                    <strong>未收录临床异常：</strong>
                    {selectedCase.unmatchedAnomalies.join('、')}
                  </div>
                )}
              </section>

              {/* 2. 人工复核表单（金融合规必留人工裁决环节） */}
              <form
                onSubmit={handleSubmitReview}
                className="border border-[#0F4C81]/30 rounded-lg p-4 space-y-3 bg-[#F8FAFC]"
              >
                <div className="font-semibold text-slate-900 flex items-center gap-1.5">
                  <UserCheck className="w-4 h-4 text-[#0F4C81]" />
                  核保员人工复核操作
                </div>

                <div className="grid grid-cols-2 sm:grid-cols-3 gap-3">
                  <label className="block">
                    <span className="text-slate-600">复核状态</span>
                    <select
                      value={revStatus}
                      onChange={(e) => handleStatusChange(e.target.value)}
                      className="mt-1 w-full px-2.5 py-1.5 rounded border border-slate-300 bg-white"
                    >
                      <option value="已确认">已确认（采纳自动结论）</option>
                      <option value="人工调整">人工调整结论</option>
                      <option value="待复核">退回待复核</option>
                    </select>
                  </label>
                  <label className="block">
                    <span className="text-slate-600">最终核保结论</span>
                    <select
                      value={revConclusion}
                      onChange={(e) => {
                        setRevConclusion(e.target.value);
                        if (e.target.value !== selectedCase.autoConclusion) {
                          setRevStatus('人工调整');
                        }
                      }}
                      className="mt-1 w-full px-2.5 py-1.5 rounded border border-slate-300 bg-white"
                    >
                      {CONCLUSIONS.map((c) => (
                        <option key={c} value={c}>
                          {c}
                        </option>
                      ))}
                    </select>
                  </label>
                  <label className="block">
                    <span className="text-slate-600">核保员姓名</span>
                    <input
                      type="text"
                      value={revName}
                      onChange={(e) => setRevName(e.target.value)}
                      className="mt-1 w-full px-2.5 py-1.5 rounded border border-slate-300 bg-white"
                    />
                  </label>
                  <label className="block">
                    <span className="text-slate-600">工单号（同步写入报告）</span>
                    <input
                      type="text"
                      value={revWorkOrder}
                      onChange={(e) => setRevWorkOrder(e.target.value)}
                      placeholder="WO-20261210-01"
                      className="mt-1 w-full px-2.5 py-1.5 rounded border border-slate-300 bg-white font-mono"
                    />
                  </label>
                  <label className="flex items-center gap-2 pt-5 col-span-2 cursor-pointer">
                    <input
                      type="checkbox"
                      checked={revTransfer}
                      onChange={(e) => setRevTransfer(e.target.checked)}
                    />
                    <span className="text-slate-700">标记为「需要人工核保跟进」</span>
                  </label>

                  {TERM_INPUTS.map(({ key, label, placeholder, numeric }) => {
                    const requirement = REVIEW_TERM_FIELDS[revConclusion]?.[key];
                    if (!requirement) return null;
                    return (
                      <label key={key} className="block">
                        <span className="text-slate-600">
                          {label}
                          {requirement === 'required' ? ' *' : '（可选）'}
                        </span>
                        <input
                          type={numeric ? 'number' : 'text'}
                          step="any"
                          value={revTerms[key]}
                          onChange={(e) => handleTermChange(key, e.target.value)}
                          placeholder={placeholder}
                          className="mt-1 w-full px-2.5 py-1.5 rounded border border-slate-300 bg-white"
                        />
                      </label>
                    );
                  })}
                </div>

                {revStatus === '人工调整' && (
                  <p className="text-slate-500">
                    系统原判：{describeAutoOutcome(selectedCase)}。保存后报告以上方填写的结论和条款为准。
                  </p>
                )}

                <label className="block">
                  <span className="text-slate-600">人工核保复核意见 / 批注</span>
                  <textarea
                    rows={2}
                    value={revNote}
                    onChange={(e) => setRevNote(e.target.value)}
                    placeholder="填写核保员核对病历/体检单后的最终意见或补充材料要求…"
                    className="mt-1 w-full px-2.5 py-1.5 rounded border border-slate-300 bg-white"
                  />
                </label>

                <div className="flex items-center justify-between gap-3">
                  <div
                    className={`flex items-center gap-1 ${
                      reviewFeedback?.ok ? 'text-emerald-700' : 'text-rose-700'
                    }`}
                  >
                    {reviewFeedback && (
                      <>
                        {reviewFeedback.ok ? (
                          <CheckCircle2 className="w-3.5 h-3.5 shrink-0" />
                        ) : (
                          <CircleAlert className="w-3.5 h-3.5 shrink-0" />
                        )}
                        <span>{reviewFeedback.text}</span>
                      </>
                    )}
                  </div>
                  <button
                    type="submit"
                    disabled={savingReview}
                    className="px-4 py-1.5 rounded-md bg-[#0F4C81] text-white font-medium hover:bg-[#0B3B66] disabled:opacity-50"
                  >
                    保存复核结果
                  </button>
                </div>
              </form>

              {/* 3. 完整对话留痕审计回放 */}
              <section className="border border-slate-200 rounded-lg p-4 space-y-2.5">
                <div className="font-semibold text-slate-900 flex items-center gap-1.5">
                  <MessageSquareText className="w-4 h-4 text-slate-500" />
                  原始对话留痕审计（{sessionMessages.length} 条）
                </div>
                {loadingMsgs ? (
                  <div className="text-slate-400">正在加载历史会话记录…</div>
                ) : sessionMessages.length === 0 ? (
                  <div className="text-slate-400">未找到关联消息记录</div>
                ) : (
                  <div className="space-y-2 max-h-64 overflow-y-auto pr-1">
                    {sessionMessages.map((m) => (
                      <div
                        key={m.id}
                        className={`p-2.5 rounded border text-xs whitespace-pre-wrap ${
                          m.role === 'user'
                            ? 'bg-sky-50/70 border-sky-200 text-slate-900'
                            : 'bg-slate-50 border-slate-200 text-slate-700'
                        }`}
                      >
                        <div className="text-[10px] text-slate-400 mb-1 flex justify-between">
                          <span>{m.role === 'user' ? '客户 / 销售' : 'AI 问询助手'}</span>
                          <span>{m.createdAt}</span>
                        </div>
                        {m.content}
                      </div>
                    ))}
                  </div>
                )}
              </section>
            </div>
          </div>
        </div>
      )}

      {reportCase && (
        <UnderwritingReportModal
          open={true}
          record={reportCase}
          onClose={() => setReportCase(null)}
        />
      )}
    </div>
  );
}
