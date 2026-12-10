import { useEffect, useState } from 'react';
import { ShieldCheck, SlidersHorizontal, Sparkles, Database } from 'lucide-react';
import { repository, type BootstrapData } from '@/services/repository';

export default function App() {
  const [data, setData] = useState<BootstrapData | null>(null);
  const [view, setView] = useState<'client' | 'admin'>('client');
  const [error, setError] = useState<string | null>(null);

  useEffect(() => {
    repository
      .bootstrap()
      .then(setData)
      .catch((err) => setError(err instanceof Error ? err.message : String(err)));
  }, []);

  return (
    <div className="min-h-screen flex flex-col bg-[#F6F8FA] text-[#0F172A]">
      <header className="h-14 px-6 bg-white border-b border-slate-200 flex items-center justify-between">
        <div className="flex items-center gap-3">
          <div className="w-8 h-8 rounded-lg bg-[#0F4C81] text-white flex items-center justify-center font-semibold tracking-tight">
            镜
          </div>
          <div>
            <div className="text-sm font-semibold leading-tight">核镜 UnderLens</div>
            <div className="text-[11px] text-slate-500">智能预核保工作台 · Milestone 1 基座已就绪</div>
          </div>
        </div>

        <div className="flex items-center gap-2 bg-slate-100 p-1 rounded-lg">
          <button
            type="button"
            onClick={() => setView('client')}
            className={`px-3.5 py-1.5 text-xs font-medium rounded-md transition ${
              view === 'client' ? 'bg-white text-[#0F4C81] shadow-xs' : 'text-slate-600 hover:text-slate-900'
            }`}
          >
            客户预核保端
          </button>
          <button
            type="button"
            onClick={() => setView('admin')}
            className={`px-3.5 py-1.5 text-xs font-medium rounded-md transition ${
              view === 'admin' ? 'bg-white text-[#0F4C81] shadow-xs' : 'text-slate-600 hover:text-slate-900'
            }`}
          >
            核保工作台
          </button>
        </div>
      </header>

      <main className="flex-1 max-w-5xl w-full mx-auto p-6">
        {error ? (
          <div className="p-4 rounded-xl bg-rose-50 border border-rose-200 text-rose-800 text-sm">
            初始化异常：{error}
          </div>
        ) : !data ? (
          <div className="p-8 text-center text-sm text-slate-500">正在加载本地 SQLite 规则与疾病库…</div>
        ) : (
          <div className="grid grid-cols-1 md:grid-cols-3 gap-4">
            <div className="bg-white rounded-xl border border-slate-200 p-5">
              <div className="flex items-center gap-2 text-xs text-slate-500 mb-2">
                <Database className="w-4 h-4 text-[#0F4C81]" />
                存储引擎
              </div>
              <div className="text-lg font-semibold">{data.mode === 'tauri-sqlite' ? '本地 SQLite (Rust)' : 'Web 本地开发模式'}</div>
              <p className="text-xs text-slate-500 mt-1">
                已装载 {data.products.length} 款险种产品 / {data.cases.length} 条核保台账
              </p>
            </div>
            <div className="bg-white rounded-xl border border-slate-200 p-5">
              <div className="flex items-center gap-2 text-xs text-slate-500 mb-2">
                <ShieldCheck className="w-4 h-4 text-teal-600" />
                确定性规则底盘
              </div>
              <div className="text-lg font-semibold">{data.rules.length} 条核保规则</div>
              <p className="text-xs text-slate-500 mt-1">
                融合 {data.diseaseTrees.length} 种精细疾病追问树（6 棵交互树 + 7 种直出）
              </p>
            </div>
            <div className="bg-white rounded-xl border border-slate-200 p-5">
              <div className="flex items-center gap-2 text-xs text-slate-500 mb-2">
                <SlidersHorizontal className="w-4 h-4 text-amber-600" />
                AI 模型接入档案
              </div>
              <div className="text-lg font-semibold">{data.providers.length} 组 Provider 模板</div>
              <p className="text-xs text-slate-500 mt-1 flex items-center gap-1">
                <Sparkles className="w-3.5 h-3.5 text-teal-600" />
                支持任意 OpenAI 兼容网关 + 离线演示兜底
              </p>
            </div>
          </div>
        )}
      </main>
    </div>
  );
}
