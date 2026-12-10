import { useEffect, useMemo, useState } from 'react';
import { SlidersHorizontal, Wifi, WifiOff } from 'lucide-react';
import { AdminWorkspace, type AdminTabKey } from '@/components/admin/AdminWorkspace';
import { ClientWorkspace } from '@/components/ClientWorkspace';
import { ProviderSwitchDrawer } from '@/components/ProviderSwitchDrawer';
import type {
  AiProviderProfile,
  AppSettingsMap,
  ProductRecord,
  RuleRecord,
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
  const [adminInitialTab, setAdminInitialTab] = useState<AdminTabKey>('overview');
  const [adminMountKey, setAdminMountKey] = useState(0);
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

  // --- AI Provider & Settings ---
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

  // --- Rules CRUD & Hot-Swap ---
  const handleSaveRule = async (rule: RuleRecord) => {
    const saved = await repository.upsertRule(rule);
    setData((prev) => {
      if (!prev) return prev;
      const idx = prev.rules.findIndex((r) => r.ruleCode === saved.ruleCode);
      const next = [...prev.rules];
      if (idx >= 0) next[idx] = saved;
      else next.unshift(saved);
      return { ...prev, rules: next };
    });
  };

  const handleToggleRule = async (ruleCode: string, enabled: boolean) => {
    await repository.toggleRule(ruleCode, enabled);
    setData((prev) =>
      prev
        ? {
            ...prev,
            rules: prev.rules.map((r) => (r.ruleCode === ruleCode ? { ...r, enabled } : r)),
          }
        : prev
    );
  };

  const handleDeleteRule = async (ruleCode: string) => {
    await repository.deleteRule(ruleCode);
    setData((prev) =>
      prev ? { ...prev, rules: prev.rules.filter((r) => r.ruleCode !== ruleCode) } : prev
    );
  };

  const handleImportRulesMerge = async (incoming: RuleRecord[]) => {
    await repository.importRulesMerge(incoming);
    const refreshed = await repository.bootstrap();
    setData((prev) => (prev ? { ...prev, rules: refreshed.rules } : refreshed));
  };

  const handleReplaceAllRules = async (incoming: RuleRecord[]) => {
    await repository.replaceAllRules(incoming);
    const refreshed = await repository.bootstrap();
    setData((prev) => (prev ? { ...prev, rules: refreshed.rules } : refreshed));
  };

  const handleResetRulesSeed = async () => {
    const restored = await repository.resetRulesToSeed();
    setData((prev) => (prev ? { ...prev, rules: restored } : prev));
  };

  // --- Products CRUD ---
  const handleSaveProduct = async (product: ProductRecord) => {
    const saved = await repository.upsertProduct(product);
    setData((prev) => {
      if (!prev) return prev;
      const idx = prev.products.findIndex((p) => p.id === saved.id);
      const next = [...prev.products];
      if (idx >= 0) next[idx] = saved;
      else next.push(saved);
      return { ...prev, products: next };
    });
  };

  const handleDeleteProduct = async (id: string) => {
    await repository.deleteProduct(id);
    setData((prev) =>
      prev ? { ...prev, products: prev.products.filter((p) => p.id !== id) } : prev
    );
  };

  // --- Underwriting Cases & Manual Review ---
  const handleCaseCreated = (created: UnderwritingCaseRecord) => {
    setData((prev) => (prev ? { ...prev, cases: [created, ...prev.cases] } : prev));
  };

  const handleUpdateCaseReview = async (params: {
    caseId: number;
    reviewStatus: string;
    finalConclusion: string;
    reviewerName: string;
    reviewNote: string;
    workOrderNo: string;
    transferToHuman: boolean;
  }) => {
    await repository.updateCaseReview(params);
    setData((prev) =>
      prev
        ? {
            ...prev,
            cases: prev.cases.map((c) =>
              c.id === params.caseId
                ? {
                    ...c,
                    reviewStatus: params.reviewStatus,
                    finalConclusion: params.finalConclusion,
                    reviewerName: params.reviewerName,
                    reviewNote: params.reviewNote,
                    workOrderNo: params.workOrderNo,
                    transferToHuman: params.transferToHuman,
                  }
                : c
            ),
          }
        : prev
    );
  };

  const handleDeleteCase = async (caseId: number) => {
    await repository.deleteCase(caseId);
    setData((prev) =>
      prev ? { ...prev, cases: prev.cases.filter((c) => c.id !== caseId) } : prev
    );
  };

  const jumpToAdminCases = () => {
    setAdminInitialTab('cases');
    setAdminMountKey((k) => k + 1);
    setView('admin');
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
            onJumpToAdminCases={jumpToAdminCases}
          />
        ) : (
          <AdminWorkspace
            key={adminMountKey}
            initialTab={adminInitialTab}
            rules={data.rules}
            products={data.products}
            diseaseTrees={data.diseaseTrees}
            cases={data.cases}
            onSaveRule={handleSaveRule}
            onToggleRule={handleToggleRule}
            onDeleteRule={handleDeleteRule}
            onImportRulesMerge={handleImportRulesMerge}
            onReplaceAllRules={handleReplaceAllRules}
            onResetRulesSeed={handleResetRulesSeed}
            onSaveProduct={handleSaveProduct}
            onDeleteProduct={handleDeleteProduct}
            onUpdateCaseReview={handleUpdateCaseReview}
            onDeleteCase={handleDeleteCase}
          />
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
