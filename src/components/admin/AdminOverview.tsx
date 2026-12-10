import { ArrowRight } from 'lucide-react';
import { computeAdminOverviewStats } from '@/core/adminHelpers';
import type {
  DiseaseTreeRecord,
  ProductRecord,
  RuleRecord,
  UnderwritingCaseRecord,
} from '@/core/types';
import { ConclusionBadge } from '../ConclusionBadge';

interface AdminOverviewProps {
  rules: RuleRecord[];
  products: ProductRecord[];
  diseaseTrees: DiseaseTreeRecord[];
  cases: UnderwritingCaseRecord[];
  onNavigateTab: (tab: 'overview' | 'rules' | 'products' | 'cases') => void;
  onInspectCase: (caseNo: string) => void;
}

export function AdminOverview({
  rules,
  products,
  diseaseTrees,
  cases,
  onNavigateTab,
  onInspectCase,
}: AdminOverviewProps) {
  const stats = computeAdminOverviewStats(rules, products, cases);
  const pendingQueue = cases.filter((c) => c.reviewStatus === '待复核').slice(0, 6);

  return (
    <div className="space-y-6">
      <div className="flex flex-wrap items-end justify-between gap-4">
        <div>
          <h1 className="text-lg font-semibold text-slate-900">核保后台概览</h1>
          <p className="text-xs text-slate-500 mt-0.5">
            本地 SQLite 规则底盘、产品配置与预核保留痕台账实时汇总
          </p>
        </div>
        <div className="flex items-center gap-2 text-xs">
          <button
            type="button"
            onClick={() => onNavigateTab('rules')}
            className="px-3 py-1.5 rounded-md border border-slate-300 bg-white text-slate-700 hover:bg-slate-50 transition"
          >
            管理规则库
          </button>
          <button
            type="button"
            onClick={() => onNavigateTab('cases')}
            className="px-3 py-1.5 rounded-md bg-[#0F4C81] text-white hover:bg-[#0B3B66] transition"
          >
            进入人工复核台
          </button>
        </div>
      </div>

      {/* 顶部关键指标行（简洁边框数据格，不堆嵌套卡片） */}
      <div className="grid grid-cols-2 lg:grid-cols-4 gap-px bg-slate-200 border border-slate-200 rounded-lg overflow-hidden tabular-nums">
        <div className="bg-white p-4">
          <div className="text-xs text-slate-500">已启用核保规则</div>
          <div className="mt-1 text-2xl font-semibold text-slate-900">
            {stats.enabledRules}
            <span className="text-xs font-normal text-slate-400 ml-1">/ {stats.totalRules}</span>
          </div>
          <div className="text-[11px] text-slate-500 mt-1">
            另融合 {diseaseTrees.length} 种精细追问疾病树
          </div>
        </div>
        <div className="bg-white p-4">
          <div className="text-xs text-slate-500">在线投保产品</div>
          <div className="mt-1 text-2xl font-semibold text-slate-900">
            {stats.enabledProducts}
            <span className="text-xs font-normal text-slate-400 ml-1">/ {stats.totalProducts}</span>
          </div>
          <div className="text-[11px] text-slate-500 mt-1">覆盖寿险 / 健康 / 重疾 / 意外险</div>
        </div>
        <div className="bg-white p-4">
          <div className="text-xs text-slate-500">累计留痕案件</div>
          <div className="mt-1 text-2xl font-semibold text-slate-900">{stats.totalCases}</div>
          <div className="text-[11px] text-slate-500 mt-1">
            建议转人工 {stats.transferHumanCases} 件
          </div>
        </div>
        <div className="bg-white p-4">
          <div className="text-xs text-slate-500">待人工复核案件</div>
          <div className="mt-1 text-2xl font-semibold text-amber-700">
            {stats.pendingReviewCases}
          </div>
          <div className="text-[11px] text-slate-500 mt-1">
            已完成复核 {stats.totalCases - stats.pendingReviewCases} 件
          </div>
        </div>
      </div>

      {/* 规则分布统计 */}
      <div className="grid grid-cols-1 lg:grid-cols-2 gap-4">
        <section className="bg-white border border-slate-200 rounded-lg p-4 space-y-3">
          <div className="flex items-center justify-between">
            <h2 className="text-sm font-semibold text-slate-900">规则库按产品类型分布</h2>
            <span className="text-xs text-slate-400 tabular-nums">共 {stats.totalRules} 条</span>
          </div>
          <div className="space-y-2.5 text-xs tabular-nums">
            {stats.rulesByProductType.map((item) => {
              const pct = stats.totalRules > 0 ? Math.round((item.count / stats.totalRules) * 100) : 0;
              return (
                <div key={item.label} className="space-y-1">
                  <div className="flex justify-between text-slate-700">
                    <span>{item.label}</span>
                    <span>
                      {item.count} 条 ({pct}%)
                    </span>
                  </div>
                  <div className="h-1.5 bg-slate-100 rounded-full overflow-hidden">
                    <div
                      className="h-full bg-[#0F4C81] rounded-full"
                      style={{ width: `${pct}%` }}
                    />
                  </div>
                </div>
              );
            })}
          </div>
        </section>

        <section className="bg-white border border-slate-200 rounded-lg p-4 space-y-3">
          <div className="flex items-center justify-between">
            <h2 className="text-sm font-semibold text-slate-900">规则库按结论类型分布</h2>
            <span className="text-xs text-slate-400">全量清洗基线</span>
          </div>
          <div className="space-y-2.5 text-xs tabular-nums">
            {stats.rulesByConclusion.map((item) => {
              const pct = stats.totalRules > 0 ? Math.round((item.count / stats.totalRules) * 100) : 0;
              return (
                <div key={item.label} className="flex items-center justify-between gap-3">
                  <ConclusionBadge conclusion={item.label} />
                  <div className="flex-1 h-1.5 bg-slate-100 rounded-full overflow-hidden">
                    <div
                      className="h-full bg-slate-600 rounded-full"
                      style={{ width: `${pct}%` }}
                    />
                  </div>
                  <span className="w-20 text-right text-slate-700">
                    {item.count} ({pct}%)
                  </span>
                </div>
              );
            })}
          </div>
        </section>
      </div>

      {/* 待复核案件队列 */}
      <section className="bg-white border border-slate-200 rounded-lg overflow-hidden">
        <div className="px-4 py-3 border-b border-slate-200 flex items-center justify-between">
          <h2 className="text-sm font-semibold text-slate-900">最近待复核核保案件</h2>
          <button
            type="button"
            onClick={() => onNavigateTab('cases')}
            className="inline-flex items-center gap-1 text-xs text-[#0F4C81] hover:underline"
          >
            查看全部台账
            <ArrowRight className="w-3.5 h-3.5" />
          </button>
        </div>
        {pendingQueue.length === 0 ? (
          <div className="p-8 text-center text-xs text-slate-500">
            当前暂无待复核案件。从顶部切换至「客户预核保端」完成一次预核保后，案件会自动流转到此队列。
          </div>
        ) : (
          <div className="overflow-x-auto">
            <table className="w-full text-xs text-left">
              <thead className="bg-[#F8FAFC] border-b border-slate-200 text-slate-500">
                <tr>
                  <th className="px-4 py-2.5 font-medium">结论编号</th>
                  <th className="px-4 py-2.5 font-medium">客户</th>
                  <th className="px-4 py-2.5 font-medium">产品</th>
                  <th className="px-4 py-2.5 font-medium">自动结论</th>
                  <th className="px-4 py-2.5 font-medium">转人工</th>
                  <th className="px-4 py-2.5 font-medium">创建时间</th>
                  <th className="px-4 py-2.5 font-medium text-right">操作</th>
                </tr>
              </thead>
              <tbody className="divide-y divide-slate-100 tabular-nums">
                {pendingQueue.map((c) => (
                  <tr key={c.caseNo} className="hover:bg-slate-50/70">
                    <td className="px-4 py-2.5 font-mono text-slate-700">{c.caseNo}</td>
                    <td className="px-4 py-2.5 text-slate-900">
                      {c.customerName}
                      <span className="text-slate-400 ml-1.5">{c.customerPhoneMasked}</span>
                    </td>
                    <td className="px-4 py-2.5 text-slate-700">{c.productName}</td>
                    <td className="px-4 py-2.5">
                      <ConclusionBadge conclusion={c.finalConclusion} />
                    </td>
                    <td className="px-4 py-2.5">
                      {c.transferToHuman ? (
                        <span className="text-indigo-700 font-medium">是</span>
                      ) : (
                        <span className="text-slate-400">否</span>
                      )}
                    </td>
                    <td className="px-4 py-2.5 text-slate-500">{c.createdAt}</td>
                    <td className="px-4 py-2.5 text-right">
                      <button
                        type="button"
                        onClick={() => onInspectCase(c.caseNo)}
                        className="text-[#0F4C81] hover:underline font-medium"
                      >
                        复核与导出
                      </button>
                    </td>
                  </tr>
                ))}
              </tbody>
            </table>
          </div>
        )}
      </section>
    </div>
  );
}
