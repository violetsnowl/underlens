import { useEffect, useMemo, useState } from 'react';
import {
  Database,
  FileSpreadsheet,
  ShieldCheck,
  SlidersHorizontal,
  Wifi,
  WifiOff,
} from 'lucide-react';
import { ClientWorkspace } from '@/components/ClientWorkspace';
import { ConclusionBadge } from '@/components/ConclusionBadge';
import { ProviderSwitchDrawer } from '@/components/ProviderSwitchDrawer';
import type {
  AiProviderProfile,
  AppSettingsMap,
  SalesCardConfig,
  UnderwritingCaseRecord,
} from '@/core/types';
import { repository, type BootstrapData } from '@/services/repository';

const DEFAULT_SALES_CARD: SalesCardConfig = {
  name: '林顾问',
  title: '资深保险规划师',
  company: '瑞泰人寿保险有限公司',
  phone: '138-0013-8000',
  wechat: 'UnderLens_Advisor',
  slogan: '专业核保前移，让每一份保障心中有数',
};

export default function App() {
  const [data, setData] = useState<BootstrapData | null>(null);
  const [view, setView] = useState<'client' | 'admin'>('client');
  const [providerDrawerOpen, setProviderDrawerOpen] = useState(false);
  const [error, setError] = useState<string | null>(null);

  useEffect(() => {
    repository
      .bootstrap()
      .then(setData)
      .catch((err) => setError(err instanceof Error ? err.message : String(err)));
  }, []);

  const activeChatProvider = useMemo(() => {
    if (!data) return null;
    return (
      data.providers.find((p) => p.id === data.settings.active_chat_provider_id) ||
      data.providers[0] ||
      null
    );
  }, [data]);

  const activeVisionProvider = useMemo(() => {
    if (!data) return null;
    return (
      data.providers.find((p) => p.id === data.settings.active_vision_provider_id) ||
      activeChatProvider
    );
  }, [data, activeChatProvider]);

  const salesCard = useMemo<SalesCardConfig>(() => {
    if (!data?.settings.sales_card_json) return DEFAULT_SALES_CARD;
    try {
      return { ...DEFAULT_SALES_CARD, ...JSON.parse(data.settings.sales_card_json) };
    } catch {
      return DEFAULT_SALES_CARD;
    }
  }, [data]);

  const offlineFallbackEnabled = data ? data.settings.offline_fallback_enabled !== 'false' : true;
  const hasRemoteChatKey = Boolean(activeChatProvider?.apiKey.trim());

  const handleSaveProvider = async (provider: AiProviderProfile) => {
    const saved = await repository.upsertProvider(provider);
    setData((prev) => {
      if (!prev) return prev;
      const idx = prev.providers.findIndex((p) => p.id === saved.id);
      const next = [...prev.providers];
      if (idx >= 0) next[idx] = saved;
      else next.push(saved);
      return { ...prev, providers: next };
    });
  };

  const handleDeleteProvider = async (id: string) => {
    await repository.deleteProvider(id);
    setData((prev) =>
      prev ? { ...prev, providers: prev.providers.filter((p) => p.id !== id) } : prev
    );
  };

  const handleUpdateSettings = async (patch: Partial<AppSettingsMap>) => {
    const nextSettings = await repository.saveSettings(patch);
    setData((prev) => (prev ? { ...prev, settings: nextSettings } : prev));
  };

  const handleSaveSalesCard = async (card: SalesCardConfig) => {
    await handleUpdateSettings({ sales_card_json: JSON.stringify(card) });
  };

  const handleCaseCreated = (created: UnderwritingCaseRecord) => {
    setData((prev) => (prev ? { ...prev, cases: [created, ...prev.cases] } : prev));
  };

  return (
    <div className="min-h-screen flex flex-col bg-[#F6F8FA] text-[#0F172A]">
      {/* 顶栏双端工作台导航 */}
      <header className="h-14 px-5 bg-white border-b border-slate-200 flex items-center justify-between gap-4 shrink-0 no-print">
        <div className="flex items-center gap-3 min-w-0">
          <div className="w-8 h-8 rounded-lg bg-[#0F4C81] text-white flex items-center justify-center font-semibold text-sm shrink-0">
            镜
          </div>
          <div className="min-w-0">
            <div className="text-sm font-semibold leading-tight text-slate-900 truncate">
              核镜 UnderLens
            </div>
            <div className="text-[11px] text-slate-500 truncate">
              智能预核保工作台 · {data?.mode === 'tauri-sqlite' ? '本地 SQLite' : 'Web 开发模式'}
            </div>
          </div>
        </div>

        {/* 客户端 / 核保后台一键切换 */}
        <nav className="flex items-center gap-1 bg-slate-100 p-1 rounded-lg">
          <button
            type="button"
            onClick={() => setView('client')}
            className={`px-3.5 py-1.5 text-xs font-medium rounded-md transition ${
              view === 'client'
                ? 'bg-white text-[#0F4C81]'
                : 'text-slate-600 hover:text-slate-900'
            }`}
          >
            客户预核保端
          </button>
          <button
            type="button"
            onClick={() => setView('admin')}
            className={`px-3.5 py-1.5 text-xs font-medium rounded-md transition inline-flex items-center gap-1.5 ${
              view === 'admin'
                ? 'bg-white text-[#0F4C81]'
                : 'text-slate-600 hover:text-slate-900'
            }`}
          >
            核保工作台
            {data && data.cases.length > 0 && (
              <span className="px-1.5 py-0.2 rounded bg-[#0F4C81]/10 text-[#0F4C81] text-[10px] tabular-nums">
                {data.cases.length}
              </span>
            )}
          </button>
        </nav>

        {/* 类 CC-Switch 快捷网关切换入口 */}
        <button
          type="button"
          onClick={() => setProviderDrawerOpen(true)}
          className="inline-flex items-center gap-2 px-3 py-1.5 rounded-lg border border-slate-200 bg-white hover:bg-slate-50 text-xs transition max-w-[260px]"
        >
          {hasRemoteChatKey ? (
            <Wifi className="w-3.5 h-3.5 text-emerald-600 shrink-0" />
          ) : (
            <WifiOff className="w-3.5 h-3.5 text-amber-600 shrink-0" />
          )}
          <span className="truncate font-medium text-slate-700">
            {hasRemoteChatKey
              ? `${activeChatProvider?.name}`
              : offlineFallbackEnabled
                ? '离线演示兜底 · 点此配 API'
                : '未配置模型 Key'}
          </span>
          <SlidersHorizontal className="w-3.5 h-3.5 text-slate-400 shrink-0" />
        </button>
      </header>

      {/* 主内容区域 */}
      <main className="flex-1 min-h-0">
        {error ? (
          <div className="max-w-3xl mx-auto mt-10 p-4 rounded-xl bg-rose-50 border border-rose-200 text-rose-800 text-sm">
            系统初始化失败：{error}
          </div>
        ) : !data ? (
          <div className="p-12 text-center text-sm text-slate-500">
            正在加载 677 条清洗规则、13 种疾病追问树与本地数据库…
          </div>
        ) : view === 'client' ? (
          <ClientWorkspace
            products={data.products}
            rules={data.rules}
            diseaseTrees={data.diseaseTrees}
            activeChatProvider={activeChatProvider}
            activeVisionProvider={activeVisionProvider}
            offlineFallbackEnabled={offlineFallbackEnabled}
            salesCard={salesCard}
            onSaveSalesCard={handleSaveSalesCard}
            onCaseCreated={handleCaseCreated}
            onJumpToAdminCases={() => setView('admin')}
          />
        ) : (
          /* Milestone 2 后台台账实时预览（Milestone 3 将升级为完整 4 栏无代码编辑器 + PDF 导出台） */
          <div className="max-w-6xl mx-auto px-6 py-8 space-y-6">
            <div className="flex flex-wrap items-center justify-between gap-4">
              <div>
                <h1 className="text-lg font-semibold text-slate-900">
                  核保后台工作台（实时留痕数据预览 · Milestone 3 即将展开完整无代码规则编辑与 PDF 导出）
                </h1>
                <p className="text-xs text-slate-500 mt-1">
                  客户端每次预核保确认已实时入库，下一阶段将接入左右双栏 AND/OR 规则编辑器、Excel 热替换与 1:1 标准核保结论 PDF 导出
                </p>
              </div>
              <div className="flex items-center gap-3 text-xs text-slate-600 tabular-nums">
                <span className="inline-flex items-center gap-1.5 px-3 py-1.5 rounded-lg bg-white border border-slate-200">
                  <ShieldCheck className="w-3.5 h-3.5 text-[#0F4C81]" />
                  {data.rules.length} 条规则
                </span>
                <span className="inline-flex items-center gap-1.5 px-3 py-1.5 rounded-lg bg-white border border-slate-200">
                  <FileSpreadsheet className="w-3.5 h-3.5 text-teal-700" />
                  {data.diseaseTrees.length} 种精细树
                </span>
                <span className="inline-flex items-center gap-1.5 px-3 py-1.5 rounded-lg bg-white border border-slate-200">
                  <Database className="w-3.5 h-3.5 text-slate-500" />
                  {data.cases.length} 条留痕案件
                </span>
              </div>
            </div>

            <div className="bg-white rounded-xl border border-slate-200 overflow-hidden">
              <div className="px-4 py-3 border-b border-slate-200 text-xs font-semibold text-slate-800">
                实时核保结论留痕台账
              </div>
              {data.cases.length === 0 ? (
                <div className="p-10 text-center text-xs text-slate-500">
                  暂无留痕案件。请先在「客户预核保端」完成一次预核保测试，案件将立即出现在此处。
                </div>
              ) : (
                <div className="overflow-x-auto">
                  <table className="w-full text-xs text-left">
                    <thead className="bg-[#F8FAFC] border-b border-slate-200 text-slate-500">
                      <tr>
                        <th className="px-4 py-2.5 font-medium">结论编号</th>
                        <th className="px-4 py-2.5 font-medium">客户 / 脱敏手机</th>
                        <th className="px-4 py-2.5 font-medium">咨询产品</th>
                        <th className="px-4 py-2.5 font-medium">核保结论</th>
                        <th className="px-4 py-2.5 font-medium">加费 / 除外</th>
                        <th className="px-4 py-2.5 font-medium">转人工</th>
                        <th className="px-4 py-2.5 font-medium">创建时间</th>
                      </tr>
                    </thead>
                    <tbody className="divide-y divide-slate-100 tabular-nums">
                      {data.cases.map((c) => (
                        <tr key={c.caseNo} className="hover:bg-slate-50/70">
                          <td className="px-4 py-3 font-mono text-slate-700">{c.caseNo}</td>
                          <td className="px-4 py-3">
                            <span className="font-medium text-slate-900">{c.customerName}</span>
                            <span className="text-slate-400 ml-1.5">{c.customerPhoneMasked}</span>
                          </td>
                          <td className="px-4 py-3 text-slate-700">
                            {c.productName}{' '}
                            <span className="font-mono text-[11px] text-slate-400">({c.productCode})</span>
                          </td>
                          <td className="px-4 py-3">
                            <ConclusionBadge conclusion={c.finalConclusion} />
                          </td>
                          <td className="px-4 py-3 text-slate-600 max-w-xs truncate">
                            {[c.extraRateInfo !== '-' ? c.extraRateInfo : null, c.exclusionParts !== '-' ? c.exclusionParts : null]
                              .filter(Boolean)
                              .join('；') || '-'}
                          </td>
                          <td className="px-4 py-3">
                            {c.transferToHuman ? (
                              <span className="px-1.5 py-0.5 rounded bg-indigo-50 text-indigo-700 font-medium">
                                是
                              </span>
                            ) : (
                              <span className="text-slate-400">否</span>
                            )}
                          </td>
                          <td className="px-4 py-3 text-slate-500">{c.createdAt}</td>
                        </tr>
                      ))}
                    </tbody>
                  </table>
                </div>
              )}
            </div>
          </div>
        )}
      </main>

      {data && (
        <ProviderSwitchDrawer
          open={providerDrawerOpen}
          onClose={() => setProviderDrawerOpen(false)}
          providers={data.providers}
          settings={data.settings}
          onSaveProvider={handleSaveProvider}
          onDeleteProvider={handleDeleteProvider}
          onUpdateSettings={handleUpdateSettings}
        />
      )}
    </div>
  );
}
