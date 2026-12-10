import { useState } from 'react';
import { Pencil, Plus, Trash2, X } from 'lucide-react';
import type { ProductRecord, RuleRecord } from '@/core/types';

interface ProductManagerViewProps {
  products: ProductRecord[];
  rules: RuleRecord[];
  onSaveProduct: (product: ProductRecord) => Promise<void>;
  onDeleteProduct: (id: string) => Promise<void>;
}

const PRODUCT_TYPES = ['健康险', '重疾险', '寿险', '意外险', '防癌险'] as const;

export function ProductManagerView({
  products,
  rules,
  onSaveProduct,
  onDeleteProduct,
}: ProductManagerViewProps) {
  const [editing, setEditing] = useState<ProductRecord | null>(null);
  const [tagsText, setTagsText] = useState('');
  const [saving, setSaving] = useState(false);

  const openCreate = () => {
    setEditing({
      id: `prod-${Date.now().toString(36)}`,
      code: '',
      name: '',
      productType: '健康险',
      maxCoverage: '最高保额 100 万',
      ageMin: 0,
      ageMax: 65,
      occupationMax: 4,
      summary: '',
      tags: [],
      enabled: true,
      updatedAt: '',
    });
    setTagsText('');
  };

  const openEdit = (p: ProductRecord) => {
    setEditing({ ...p });
    setTagsText((p.tags || []).join('，'));
  };

  const handleSubmit = async (e: React.FormEvent) => {
    e.preventDefault();
    if (!editing || !editing.code.trim() || !editing.name.trim()) return;
    setSaving(true);
    try {
      const tags = tagsText
        .split(/[，,、\s]+/)
        .map((s) => s.trim())
        .filter(Boolean);
      await onSaveProduct({ ...editing, tags });
      setEditing(null);
    } finally {
      setSaving(false);
    }
  };

  return (
    <div className="space-y-4">
      <div className="flex flex-wrap items-center justify-between gap-3">
        <div>
          <h1 className="text-lg font-semibold text-slate-900">产品管理</h1>
          <p className="text-xs text-slate-500 mt-0.5">
            维护前端客户可选险种产品与基础投保门槛（支持扩展防癌险映射演示）
          </p>
        </div>
        <button
          type="button"
          onClick={openCreate}
          className="inline-flex items-center gap-1.5 px-3.5 py-2 rounded-lg text-xs font-medium bg-[#0F4C81] text-white hover:bg-[#0B3B66] transition"
        >
          <Plus className="w-3.5 h-3.5" />
          新增产品
        </button>
      </div>

      <div className="bg-white border border-slate-200 rounded-lg overflow-hidden">
        <div className="overflow-x-auto">
          <table className="w-full text-xs text-left">
            <thead className="bg-[#F8FAFC] border-b border-slate-200 text-slate-500">
              <tr>
                <th className="px-4 py-2.5 font-medium">产品编码</th>
                <th className="px-4 py-2.5 font-medium">产品名称</th>
                <th className="px-4 py-2.5 font-medium">适用险种</th>
                <th className="px-4 py-2.5 font-medium">保额 / 投保门槛</th>
                <th className="px-4 py-2.5 font-medium">关联规则数</th>
                <th className="px-4 py-2.5 font-medium">状态</th>
                <th className="px-4 py-2.5 font-medium text-right">操作</th>
              </tr>
            </thead>
            <tbody className="divide-y divide-slate-100 tabular-nums">
              {products.map((p) => {
                const linkedCount = rules.filter(
                  (r) => r.enabled && r.productType === p.productType
                ).length;
                return (
                  <tr key={p.id} className="hover:bg-slate-50/70">
                    <td className="px-4 py-3 font-mono text-slate-700">{p.code}</td>
                    <td className="px-4 py-3">
                      <div className="font-medium text-slate-900">{p.name}</div>
                      <div className="text-[11px] text-slate-500 max-w-md truncate">{p.summary}</div>
                    </td>
                    <td className="px-4 py-3 text-slate-700">{p.productType}</td>
                    <td className="px-4 py-3 text-slate-600">
                      {p.maxCoverage} · {p.ageMin}–{p.ageMax}岁 · 1–{p.occupationMax}类
                    </td>
                    <td className="px-4 py-3 text-slate-700">{linkedCount} 条</td>
                    <td className="px-4 py-3">
                      <button
                        type="button"
                        onClick={() => onSaveProduct({ ...p, enabled: !p.enabled })}
                        className={`px-2 py-0.5 rounded text-[11px] font-medium border transition ${
                          p.enabled
                            ? 'bg-emerald-50 border-emerald-200 text-emerald-800'
                            : 'bg-slate-100 border-slate-200 text-slate-500'
                        }`}
                      >
                        {p.enabled ? '已上架' : '已下架'}
                      </button>
                    </td>
                    <td className="px-4 py-3 text-right space-x-2">
                      <button
                        type="button"
                        onClick={() => openEdit(p)}
                        className="inline-flex items-center gap-1 text-[#0F4C81] hover:underline"
                      >
                        <Pencil className="w-3 h-3" />
                        编辑
                      </button>
                      <button
                        type="button"
                        onClick={() => {
                          if (window.confirm(`确认删除产品「${p.name}」吗？`)) {
                            onDeleteProduct(p.id);
                          }
                        }}
                        className="inline-flex items-center gap-1 text-rose-600 hover:underline"
                      >
                        <Trash2 className="w-3 h-3" />
                        删除
                      </button>
                    </td>
                  </tr>
                );
              })}
            </tbody>
          </table>
        </div>
      </div>

      {/* 新增/编辑产品弹窗 */}
      {editing && (
        <div
          className="fixed inset-0 z-50 bg-slate-950/35 flex items-center justify-center p-4"
          onClick={(e) => {
            if (e.target === e.currentTarget) setEditing(null);
          }}
        >
          <form
            onSubmit={handleSubmit}
            className="bg-white rounded-xl border border-slate-200 w-full max-w-xl overflow-hidden"
          >
            <div className="px-5 py-3.5 border-b border-slate-200 flex items-center justify-between">
              <h2 className="text-sm font-semibold text-slate-900">
                {products.some((p) => p.id === editing.id) ? '编辑产品' : '新增险种产品'}
              </h2>
              <button
                type="button"
                onClick={() => setEditing(null)}
                className="p-1 rounded text-slate-500 hover:bg-slate-100"
              >
                <X className="w-4 h-4" />
              </button>
            </div>

            <div className="p-5 space-y-3.5 text-xs">
              <div className="grid grid-cols-2 gap-3">
                <label className="block">
                  <span className="text-slate-600 font-medium">产品编码 *</span>
                  <input
                    required
                    type="text"
                    value={editing.code}
                    onChange={(e) => setEditing({ ...editing, code: e.target.value })}
                    placeholder="如 CANCER-001"
                    className="mt-1 w-full px-2.5 py-1.5 rounded border border-slate-300 font-mono"
                  />
                </label>
                <label className="block">
                  <span className="text-slate-600 font-medium">适用险种 *</span>
                  <select
                    value={editing.productType}
                    onChange={(e) => setEditing({ ...editing, productType: e.target.value })}
                    className="mt-1 w-full px-2.5 py-1.5 rounded border border-slate-300 bg-white"
                  >
                    {PRODUCT_TYPES.map((t) => (
                      <option key={t} value={t}>
                        {t}
                      </option>
                    ))}
                  </select>
                </label>
              </div>

              <label className="block">
                <span className="text-slate-600 font-medium">产品名称 *</span>
                <input
                  required
                  type="text"
                  value={editing.name}
                  onChange={(e) => setEditing({ ...editing, name: e.target.value })}
                  placeholder="例如：瑞泰防癌医疗保"
                  className="mt-1 w-full px-2.5 py-1.5 rounded border border-slate-300"
                />
              </label>

              <div className="grid grid-cols-4 gap-2.5">
                <label className="block col-span-2">
                  <span className="text-slate-600 font-medium">保额描述</span>
                  <input
                    type="text"
                    value={editing.maxCoverage}
                    onChange={(e) => setEditing({ ...editing, maxCoverage: e.target.value })}
                    className="mt-1 w-full px-2.5 py-1.5 rounded border border-slate-300"
                  />
                </label>
                <label className="block">
                  <span className="text-slate-600 font-medium">最高年龄</span>
                  <input
                    type="number"
                    value={editing.ageMax}
                    onChange={(e) => setEditing({ ...editing, ageMax: Number(e.target.value) || 65 })}
                    className="mt-1 w-full px-2.5 py-1.5 rounded border border-slate-300 tabular-nums"
                  />
                </label>
                <label className="block">
                  <span className="text-slate-600 font-medium">最高职业类</span>
                  <input
                    type="number"
                    min={1}
                    max={6}
                    value={editing.occupationMax}
                    onChange={(e) =>
                      setEditing({ ...editing, occupationMax: Number(e.target.value) || 4 })
                    }
                    className="mt-1 w-full px-2.5 py-1.5 rounded border border-slate-300 tabular-nums"
                  />
                </label>
              </div>

              <label className="block">
                <span className="text-slate-600 font-medium">产品简介</span>
                <textarea
                  rows={2}
                  value={editing.summary}
                  onChange={(e) => setEditing({ ...editing, summary: e.target.value })}
                  className="mt-1 w-full px-2.5 py-1.5 rounded border border-slate-300"
                />
              </label>

              <label className="block">
                <span className="text-slate-600 font-medium">标签（逗号分隔）</span>
                <input
                  type="text"
                  value={tagsText}
                  onChange={(e) => setTagsText(e.target.value)}
                  placeholder="百万医疗，住院报销"
                  className="mt-1 w-full px-2.5 py-1.5 rounded border border-slate-300"
                />
              </label>
            </div>

            <div className="px-5 py-3 border-t border-slate-200 bg-[#F8FAFC] flex justify-end gap-2">
              <button
                type="button"
                onClick={() => setEditing(null)}
                className="px-3.5 py-1.5 rounded-md text-xs border border-slate-300 bg-white text-slate-700"
              >
                取消
              </button>
              <button
                type="submit"
                disabled={saving}
                className="px-4 py-1.5 rounded-md text-xs font-medium bg-[#0F4C81] text-white hover:bg-[#0B3B66] disabled:opacity-50"
              >
                保存产品
              </button>
            </div>
          </form>
        </div>
      )}
    </div>
  );
}
