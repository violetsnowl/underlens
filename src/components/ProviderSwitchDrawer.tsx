import { useEffect, useState } from 'react';
import {
  CheckCircle2,
  Eye,
  EyeOff,
  Loader2,
  MessageSquare,
  Plus,
  Radio,
  ScanEye,
  ShieldAlert,
  Trash2,
  WifiOff,
  X,
} from 'lucide-react';
import type { AiProviderProfile, AppSettingsMap } from '@/core/types';
import { pingAiProvider, type AiProxyResult } from '@/services/aiClient';

interface ProviderSwitchDrawerProps {
  open: boolean;
  onClose: () => void;
  providers: AiProviderProfile[];
  settings: AppSettingsMap;
  onSaveProvider: (provider: AiProviderProfile) => Promise<void>;
  onDeleteProvider: (id: string) => Promise<void>;
  onUpdateSettings: (patch: Partial<AppSettingsMap>) => Promise<void>;
}

export function ProviderSwitchDrawer({
  open,
  onClose,
  providers,
  settings,
  onSaveProvider,
  onDeleteProvider,
  onUpdateSettings,
}: ProviderSwitchDrawerProps) {
  const [selectedId, setSelectedId] = useState<string>('');
  const [draft, setDraft] = useState<AiProviderProfile | null>(null);
  const [extraHeadersText, setExtraHeadersText] = useState('{}');
  const [showKey, setShowKey] = useState(false);
  const [saving, setSaving] = useState(false);
  const [saveNotice, setSaveNotice] = useState<string | null>(null);
  const [pinging, setPinging] = useState(false);
  const [pingResult, setPingResult] = useState<AiProxyResult | null>(null);

  const activeChatId = settings.active_chat_provider_id;
  const activeVisionId = settings.active_vision_provider_id;
  const offlineFallback = settings.offline_fallback_enabled !== 'false';

  useEffect(() => {
    if (!open) return;
    const initialId =
      providers.find((p) => p.id === selectedId)?.id ||
      providers.find((p) => p.id === activeChatId)?.id ||
      providers[0]?.id ||
      '';
    setSelectedId(initialId);
  }, [open, providers, activeChatId, selectedId]);

  useEffect(() => {
    const found = providers.find((p) => p.id === selectedId) || null;
    if (found) {
      setDraft({ ...found, extraHeaders: { ...(found.extraHeaders || {}) } });
      setExtraHeadersText(
        Object.keys(found.extraHeaders || {}).length > 0
          ? JSON.stringify(found.extraHeaders, null, 2)
          : '{}'
      );
      setPingResult(null);
      setSaveNotice(null);
    }
  }, [selectedId, providers]);

  if (!open) return null;

  const handleCreateNew = () => {
    const id = `custom-${Date.now()}`;
    const created: AiProviderProfile = {
      id,
      name: '新第三方 OpenAI 兼容网关',
      vendor: 'Custom',
      baseUrl: 'https://api.openai.com/v1',
      apiKey: '',
      chatModel: 'gpt-4o-mini',
      visionModel: '',
      temperature: 0.2,
      timeoutSecs: 45,
      extraHeaders: {},
      notes: '',
      updatedAt: '',
    };
    setDraft(created);
    setSelectedId(id);
    setExtraHeadersText('{}');
    setPingResult(null);
    setSaveNotice('尚未保存，填完 Base URL / Key / 模型名后点击保存即可启用');
  };

  const parseHeadersSafe = (): Record<string, string> | null => {
    const trimmed = extraHeadersText.trim();
    if (!trimmed || trimmed === '{}') return {};
    try {
      const obj = JSON.parse(trimmed) as Record<string, unknown>;
      const out: Record<string, string> = {};
      for (const [k, v] of Object.entries(obj)) {
        out[k] = String(v);
      }
      return out;
    } catch {
      return null;
    }
  };

  const handleSave = async () => {
    if (!draft) return;
    if (!draft.name.trim() || !draft.baseUrl.trim()) {
      setSaveNotice('配置名称和 Base URL 为必填项');
      return;
    }
    const headers = parseHeadersSafe();
    if (!headers) {
      setSaveNotice('自定义请求头必须是合法 JSON 对象，例如 {"HTTP-Referer": "https://example.com"}');
      return;
    }
    setSaving(true);
    try {
      await onSaveProvider({ ...draft, extraHeaders: headers });
      setSaveNotice('配置已保存至本地 SQLite（密钥仅保存在本机，不会提交 Git）');
    } finally {
      setSaving(false);
    }
  };

  const handlePing = async (modelToTest?: string) => {
    if (!draft) return;
    const headers = parseHeadersSafe();
    if (!headers) {
      setSaveNotice('自定义请求头 JSON 格式有误，请修正后再测速');
      return;
    }
    setPinging(true);
    setPingResult(null);
    try {
      const res = await pingAiProvider({ ...draft, extraHeaders: headers }, modelToTest);
      setPingResult(res);
    } finally {
      setPinging(false);
    }
  };

  const handleDelete = async () => {
    if (!draft) return;
    if (providers.length <= 1) {
      setSaveNotice('至少需保留 1 组模型配置');
      return;
    }
    const idToRemove = draft.id;
    await onDeleteProvider(idToRemove);
    const next = providers.find((p) => p.id !== idToRemove);
    if (next) setSelectedId(next.id);
  };

  const isExisting = draft ? providers.some((p) => p.id === draft.id) : false;

  return (
    <div
      className="fixed inset-0 z-50 bg-slate-950/35 flex justify-end no-print"
      onClick={(e) => {
        if (e.target === e.currentTarget) onClose();
      }}
    >
      <div className="w-full max-w-4xl bg-white h-full border-l border-slate-200 flex flex-col">
        {/* 顶栏 */}
        <div className="px-6 py-4 border-b border-slate-200 flex items-center justify-between">
          <div>
            <h2 className="text-base font-semibold text-slate-900">
              AI 模型接入与多网关切换中心
            </h2>
            <p className="text-xs text-slate-500 mt-0.5">
              支持任意 OpenAI 兼容协议（DeepSeek / 百炼 Qwen-VL / Gemini 网关 / OneAPI / Ollama），按对话与多模态视觉独立切换
            </p>
          </div>
          <button
            type="button"
            onClick={onClose}
            className="p-2 rounded-lg text-slate-500 hover:bg-slate-100 hover:text-slate-900 transition"
            aria-label="关闭模型配置面板"
          >
            <X className="w-4 h-4" />
          </button>
        </div>

        {/* 离线兜底开关条 */}
        <div className="px-6 py-3 bg-[#F6F8FA] border-b border-slate-200 flex flex-wrap items-center justify-between gap-3">
          <div className="flex items-center gap-2.5 text-xs text-slate-700">
            <WifiOff className="w-4 h-4 text-[#0F4C81]" />
            <span>
              <strong>离线演示兜底模式</strong>：未填 Key 或现场断网时，自动启用本地确定性抽槽与官方体检报告真值解析，确保全链路零卡顿。
            </span>
          </div>
          <button
            type="button"
            onClick={() =>
              onUpdateSettings({
                offline_fallback_enabled: offlineFallback ? 'false' : 'true',
              })
            }
            className={`px-3 py-1.5 rounded-md text-xs font-medium border transition ${
              offlineFallback
                ? 'bg-emerald-50 border-emerald-300 text-emerald-800'
                : 'bg-white border-slate-300 text-slate-600 hover:bg-slate-50'
            }`}
          >
            {offlineFallback ? '已开启离线兜底' : '已关闭（仅走远端 API）'}
          </button>
        </div>

        {/* 主体双栏 */}
        <div className="flex-1 min-h-0 flex">
          {/* 左栏：Provider Profile 切换列表 */}
          <aside className="w-72 border-r border-slate-200 bg-[#F8FAFC] flex flex-col">
            <div className="p-3 border-b border-slate-200 flex items-center justify-between">
              <span className="text-xs font-medium text-slate-600">
                已保存网关（{providers.length}）
              </span>
              <button
                type="button"
                onClick={handleCreateNew}
                className="inline-flex items-center gap-1 px-2.5 py-1 rounded-md text-xs font-medium bg-[#0F4C81] text-white hover:bg-[#0B3B66] transition"
              >
                <Plus className="w-3.5 h-3.5" />
                新增
              </button>
            </div>
            <div className="flex-1 overflow-y-auto p-2 space-y-1.5">
              {providers.map((p) => {
                const isSelected = p.id === selectedId;
                const isChat = p.id === activeChatId;
                const isVision = p.id === activeVisionId;
                const hasKey = Boolean(p.apiKey.trim());
                return (
                  <button
                    key={p.id}
                    type="button"
                    onClick={() => setSelectedId(p.id)}
                    className={`w-full text-left p-3 rounded-lg border transition ${
                      isSelected
                        ? 'bg-white border-[#0F4C81] ring-1 ring-[#0F4C81]/20'
                        : 'bg-transparent border-transparent hover:bg-white hover:border-slate-200'
                    }`}
                  >
                    <div className="flex items-center justify-between gap-2">
                      <span className="text-sm font-medium text-slate-900 truncate">
                        {p.name}
                      </span>
                      <span
                        className={`w-2 h-2 rounded-full shrink-0 ${
                          hasKey ? 'bg-emerald-500' : 'bg-slate-300'
                        }`}
                        title={hasKey ? '已配置 API Key' : '尚未填写 API Key'}
                      />
                    </div>
                    <div className="text-[11px] text-slate-500 truncate mt-1 font-mono">
                      {p.chatModel || p.visionModel || '未指定模型'}
                    </div>
                    <div className="flex flex-wrap items-center gap-1.5 mt-2">
                      {isChat && (
                        <span className="inline-flex items-center gap-1 px-1.5 py-0.5 rounded text-[10px] font-medium bg-[#0F4C81]/10 text-[#0F4C81]">
                          <MessageSquare className="w-2.5 h-2.5" />
                          对话激活
                        </span>
                      )}
                      {isVision && (
                        <span className="inline-flex items-center gap-1 px-1.5 py-0.5 rounded text-[10px] font-medium bg-teal-50 text-teal-800 border border-teal-200">
                          <ScanEye className="w-2.5 h-2.5" />
                          视觉激活
                        </span>
                      )}
                      {!hasKey && (
                        <span className="px-1.5 py-0.5 rounded text-[10px] bg-slate-100 text-slate-500">
                          待填 Key
                        </span>
                      )}
                    </div>
                  </button>
                );
              })}
            </div>
          </aside>

          {/* 右栏：Provider 详情编辑与切换 */}
          <div className="flex-1 overflow-y-auto p-6">
            {!draft ? (
              <div className="text-sm text-slate-500">请在左侧选择或新建一组 API 网关配置。</div>
            ) : (
              <div className="space-y-5 max-w-2xl">
                {/* 角色快速激活条 */}
                <div className="flex flex-wrap items-center justify-between gap-2 pb-4 border-b border-slate-200">
                  <div className="flex items-center gap-2">
                    <button
                      type="button"
                      disabled={!isExisting}
                      onClick={() => onUpdateSettings({ active_chat_provider_id: draft.id })}
                      className={`inline-flex items-center gap-1.5 px-3 py-1.5 rounded-md text-xs font-medium border transition disabled:opacity-40 ${
                        activeChatId === draft.id
                          ? 'bg-[#0F4C81] border-[#0F4C81] text-white'
                          : 'bg-white border-slate-300 text-slate-700 hover:bg-slate-50'
                      }`}
                    >
                      <MessageSquare className="w-3.5 h-3.5" />
                      {activeChatId === draft.id ? '当前对话默认网关' : '设为对话默认网关'}
                    </button>
                    <button
                      type="button"
                      disabled={!isExisting}
                      onClick={() => onUpdateSettings({ active_vision_provider_id: draft.id })}
                      className={`inline-flex items-center gap-1.5 px-3 py-1.5 rounded-md text-xs font-medium border transition disabled:opacity-40 ${
                        activeVisionId === draft.id
                          ? 'bg-teal-700 border-teal-700 text-white'
                          : 'bg-white border-slate-300 text-slate-700 hover:bg-slate-50'
                      }`}
                    >
                      <ScanEye className="w-3.5 h-3.5" />
                      {activeVisionId === draft.id ? '当前体检解析网关' : '设为体检解析网关'}
                    </button>
                  </div>

                  {isExisting && (
                    <button
                      type="button"
                      onClick={handleDelete}
                      className="inline-flex items-center gap-1 px-2.5 py-1.5 rounded-md text-xs text-rose-700 hover:bg-rose-50 transition"
                    >
                      <Trash2 className="w-3.5 h-3.5" />
                      删除
                    </button>
                  )}
                </div>

                {/* 基本字段 */}
                <div className="grid grid-cols-1 sm:grid-cols-2 gap-4">
                  <label className="block">
                    <span className="text-xs font-medium text-slate-700">配置名称 *</span>
                    <input
                      type="text"
                      value={draft.name}
                      onChange={(e) => setDraft({ ...draft, name: e.target.value })}
                      placeholder="例如：DeepSeek 官方 / 硅基流动"
                      className="mt-1 w-full px-3 py-2 text-sm rounded-lg border border-slate-300 focus:outline-none focus:border-[#0F4C81] focus:ring-2 focus:ring-[#0F4C81]/15"
                    />
                  </label>
                  <label className="block">
                    <span className="text-xs font-medium text-slate-700">服务商标签</span>
                    <input
                      type="text"
                      value={draft.vendor}
                      onChange={(e) => setDraft({ ...draft, vendor: e.target.value })}
                      placeholder="DeepSeek / DashScope / Custom"
                      className="mt-1 w-full px-3 py-2 text-sm rounded-lg border border-slate-300 focus:outline-none focus:border-[#0F4C81] focus:ring-2 focus:ring-[#0F4C81]/15"
                    />
                  </label>
                </div>

                <label className="block">
                  <span className="text-xs font-medium text-slate-700">
                    Base URL（OpenAI 兼容根地址，自动拼接 <code className="text-[11px] bg-slate-100 px-1 rounded">/chat/completions</code>）*
                  </span>
                  <input
                    type="url"
                    value={draft.baseUrl}
                    onChange={(e) => setDraft({ ...draft, baseUrl: e.target.value })}
                    placeholder="https://api.deepseek.com/v1"
                    className="mt-1 w-full px-3 py-2 text-sm font-mono rounded-lg border border-slate-300 focus:outline-none focus:border-[#0F4C81] focus:ring-2 focus:ring-[#0F4C81]/15"
                  />
                </label>

                <label className="block">
                  <span className="text-xs font-medium text-slate-700">
                    API Key（仅保存在本机 SQLite，严禁外泄或提交仓库）
                  </span>
                  <div className="mt-1 relative">
                    <input
                      type={showKey ? 'text' : 'password'}
                      value={draft.apiKey}
                      onChange={(e) => setDraft({ ...draft, apiKey: e.target.value })}
                      placeholder="sk-..."
                      className="w-full pl-3 pr-10 py-2 text-sm font-mono rounded-lg border border-slate-300 focus:outline-none focus:border-[#0F4C81] focus:ring-2 focus:ring-[#0F4C81]/15"
                    />
                    <button
                      type="button"
                      onClick={() => setShowKey((v) => !v)}
                      className="absolute right-2.5 top-1/2 -translate-y-1/2 text-slate-400 hover:text-slate-700"
                      aria-label={showKey ? '隐藏密钥' : '显示密钥'}
                    >
                      {showKey ? <EyeOff className="w-4 h-4" /> : <Eye className="w-4 h-4" />}
                    </button>
                  </div>
                </label>

                <div className="grid grid-cols-1 sm:grid-cols-2 gap-4">
                  <label className="block">
                    <span className="text-xs font-medium text-slate-700">对话抽槽模型（Chat Model ID）</span>
                    <input
                      type="text"
                      value={draft.chatModel}
                      onChange={(e) => setDraft({ ...draft, chatModel: e.target.value })}
                      placeholder="deepseek-chat / qwen-plus"
                      className="mt-1 w-full px-3 py-2 text-sm font-mono rounded-lg border border-slate-300 focus:outline-none focus:border-[#0F4C81] focus:ring-2 focus:ring-[#0F4C81]/15"
                    />
                  </label>
                  <label className="block">
                    <span className="text-xs font-medium text-slate-700">体检多模态模型（Vision Model ID，可选）</span>
                    <input
                      type="text"
                      value={draft.visionModel}
                      onChange={(e) => setDraft({ ...draft, visionModel: e.target.value })}
                      placeholder="qwen-vl-max / gemini-2.5-flash"
                      className="mt-1 w-full px-3 py-2 text-sm font-mono rounded-lg border border-slate-300 focus:outline-none focus:border-[#0F4C81] focus:ring-2 focus:ring-[#0F4C81]/15"
                    />
                  </label>
                </div>

                <div className="grid grid-cols-2 gap-4">
                  <label className="block">
                    <span className="text-xs font-medium text-slate-700">Temperature（推荐 0.1–0.2）</span>
                    <input
                      type="number"
                      step="0.1"
                      min="0"
                      max="1"
                      value={draft.temperature}
                      onChange={(e) =>
                        setDraft({ ...draft, temperature: Number(e.target.value) || 0.2 })
                      }
                      className="mt-1 w-full px-3 py-2 text-sm tabular-nums rounded-lg border border-slate-300 focus:outline-none focus:border-[#0F4C81]"
                    />
                  </label>
                  <label className="block">
                    <span className="text-xs font-medium text-slate-700">超时（秒）</span>
                    <input
                      type="number"
                      min="5"
                      max="180"
                      value={draft.timeoutSecs}
                      onChange={(e) =>
                        setDraft({ ...draft, timeoutSecs: Number(e.target.value) || 45 })
                      }
                      className="mt-1 w-full px-3 py-2 text-sm tabular-nums rounded-lg border border-slate-300 focus:outline-none focus:border-[#0F4C81]"
                    />
                  </label>
                </div>

                <label className="block">
                  <span className="text-xs font-medium text-slate-700">
                    额外请求头（JSON，可选，如 OpenRouter 的 HTTP-Referer / X-Title）
                  </span>
                  <textarea
                    rows={2}
                    value={extraHeadersText}
                    onChange={(e) => setExtraHeadersText(e.target.value)}
                    className="mt-1 w-full px-3 py-2 text-xs font-mono rounded-lg border border-slate-300 focus:outline-none focus:border-[#0F4C81]"
                  />
                </label>

                <label className="block">
                  <span className="text-xs font-medium text-slate-700">备注说明</span>
                  <input
                    type="text"
                    value={draft.notes}
                    onChange={(e) => setDraft({ ...draft, notes: e.target.value })}
                    placeholder="记录用途或额度说明"
                    className="mt-1 w-full px-3 py-2 text-sm rounded-lg border border-slate-300 focus:outline-none focus:border-[#0F4C81]"
                  />
                </label>

                {/* 测速 & 保存按钮组 */}
                <div className="pt-2 flex flex-wrap items-center gap-3">
                  <button
                    type="button"
                    disabled={saving}
                    onClick={handleSave}
                    className="inline-flex items-center gap-1.5 px-4 py-2 rounded-lg text-sm font-medium bg-[#0F4C81] text-white hover:bg-[#0B3B66] disabled:opacity-50 transition"
                  >
                    {saving && <Loader2 className="w-4 h-4 animate-spin" />}
                    保存网关配置
                  </button>
                  <button
                    type="button"
                    disabled={pinging}
                    onClick={() => handlePing(draft.chatModel || draft.visionModel)}
                    className="inline-flex items-center gap-1.5 px-3.5 py-2 rounded-lg text-sm font-medium border border-slate-300 text-slate-700 bg-white hover:bg-slate-50 disabled:opacity-50 transition"
                  >
                    {pinging ? (
                      <Loader2 className="w-4 h-4 animate-spin" />
                    ) : (
                      <Radio className="w-4 h-4 text-[#0F4C81]" />
                    )}
                    测试对话连通性
                  </button>
                  {draft.visionModel.trim() && draft.visionModel !== draft.chatModel && (
                    <button
                      type="button"
                      disabled={pinging}
                      onClick={() => handlePing(draft.visionModel)}
                      className="inline-flex items-center gap-1.5 px-3.5 py-2 rounded-lg text-sm font-medium border border-slate-300 text-slate-700 bg-white hover:bg-slate-50 disabled:opacity-50 transition"
                    >
                      <ScanEye className="w-4 h-4 text-teal-700" />
                      测试视觉模型
                    </button>
                  )}
                </div>

                {saveNotice && (
                  <div className="p-3 rounded-lg bg-slate-50 border border-slate-200 text-xs text-slate-700">
                    {saveNotice}
                  </div>
                )}

                {pingResult && (
                  <div
                    className={`p-3.5 rounded-lg border text-xs flex items-start gap-2.5 ${
                      pingResult.ok
                        ? 'bg-emerald-50 border-emerald-200 text-emerald-900'
                        : 'bg-rose-50 border-rose-200 text-rose-900'
                    }`}
                  >
                    {pingResult.ok ? (
                      <CheckCircle2 className="w-4 h-4 text-emerald-600 shrink-0 mt-0.5" />
                    ) : (
                      <ShieldAlert className="w-4 h-4 text-rose-600 shrink-0 mt-0.5" />
                    )}
                    <div className="space-y-0.5">
                      <div className="font-medium">
                        {pingResult.ok
                          ? `连接正常（HTTP ${pingResult.status} · 耗时 ${pingResult.latencyMs} ms）`
                          : `连接失败（HTTP ${pingResult.status} · 耗时 ${pingResult.latencyMs} ms）`}
                      </div>
                      {pingResult.error && <div className="opacity-90 break-all">{pingResult.error}</div>}
                    </div>
                  </div>
                )}
              </div>
            )}
          </div>
        </div>
      </div>
    </div>
  );
}
