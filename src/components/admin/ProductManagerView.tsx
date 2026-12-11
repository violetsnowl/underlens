import { useState } from 'react';
import type { ProductRecord, RuleRecord } from '@/core/types';
import { getProductPlate } from '../plate/palettes';
import { Drawer } from '../ui/Drawer';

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
    <div className="rise">
      <div className="page-head">
        <div>
          <h1 className="t-title">产品管理</h1>
          <p className="mt-1.5 text-[var(--ink-2)]">
            客户在「预核保」里能选到的产品，以及各自的投保门槛。
          </p>
        </div>
        <button type="button" onClick={openCreate} className="btn btn-solid">
          新增产品
        </button>
      </div>

      <div className="overflow-x-auto">
        <table className="tbl">
          <thead>
            <tr>
              <th>产品</th>
              <th>险种</th>
              <th>保额与投保门槛</th>
              <th>关联规则</th>
              <th>状态</th>
              <th>
                <span className="sr-only">操作</span>
              </th>
            </tr>
          </thead>
          <tbody>
            {products.map((p) => {
              const linkedCount = rules.filter(
                (r) => r.enabled && r.productType === p.productType
              ).length;
              const plate = getProductPlate(p);
              return (
                <tr key={p.id} className={p.enabled ? undefined : 'text-[var(--ink-2)]'}>
                  <td className="w-[38%]">
                    <div className="flex items-center gap-4">
                      <span
                        aria-hidden="true"
                        className="seal"
                        style={{
                          backgroundColor: plate.palette.ground,
                          color: plate.palette.figure[0],
                        }}
                      >
                        {plate.glyph}
                      </span>
                      <div className="min-w-0">
                        <div className="text-lede font-semibold">{p.name}</div>
                        <div className="text-note text-[var(--ink-2)]">
                          {p.code}，{p.summary}
                        </div>
                      </div>
                    </div>
                  </td>
                  <td className="whitespace-nowrap">{p.productType}</td>
                  <td>
                    {p.maxCoverage}
                    <div className="text-note text-[var(--ink-2)]">
                      {p.ageMin} 到 {p.ageMax} 岁，1 到 {p.occupationMax} 类职业
                    </div>
                  </td>
                  <td className="whitespace-nowrap">{linkedCount} 条</td>
                  <td className="whitespace-nowrap">
                    <button
                      type="button"
                      role="switch"
                      aria-checked={p.enabled}
                      onClick={() => onSaveProduct({ ...p, enabled: !p.enabled })}
                      className="switch"
                    >
                      {p.enabled ? '已上架' : '已下架'}
                    </button>
                  </td>
                  <td className="whitespace-nowrap text-right">
                    <button type="button" onClick={() => openEdit(p)} className="link">
                      编辑
                    </button>
                    <button
                      type="button"
                      onClick={() => {
                        if (window.confirm(`确认删除产品「${p.name}」吗？`)) {
                          onDeleteProduct(p.id);
                        }
                      }}
                      className="link ml-5 text-alarm"
                    >
                      删除
                    </button>
                  </td>
                </tr>
              );
            })}
          </tbody>
        </table>
      </div>

      {editing && (
        <Drawer
          width={560}
          label="产品编辑"
          title={products.some((p) => p.id === editing.id) ? '编辑产品' : '新增产品'}
          onClose={() => setEditing(null)}
        >
          <form onSubmit={handleSubmit} className="flex min-h-0 flex-1 flex-col">
            <div className="drawer-body space-y-6">
              <div className="grid grid-cols-2 gap-x-8 gap-y-6">
                <label className="box">
                  <span>产品编码 *</span>
                  <input
                    required
                    type="text"
                    value={editing.code}
                    onChange={(e) => setEditing({ ...editing, code: e.target.value })}
                    placeholder="如 CANCER-001"
                    className="inp"
                  />
                </label>
                <label className="box">
                  <span>适用险种 *</span>
                  <select
                    value={editing.productType}
                    onChange={(e) => setEditing({ ...editing, productType: e.target.value })}
                    className="inp"
                  >
                    {PRODUCT_TYPES.map((t) => (
                      <option key={t} value={t}>
                        {t}
                      </option>
                    ))}
                  </select>
                </label>
              </div>

              <label className="box">
                <span>产品名称 *</span>
                <input
                  required
                  type="text"
                  value={editing.name}
                  onChange={(e) => setEditing({ ...editing, name: e.target.value })}
                  placeholder="例如：瑞泰防癌医疗保"
                  className="inp"
                />
              </label>

              <label className="box">
                <span>保额描述</span>
                <input
                  type="text"
                  value={editing.maxCoverage}
                  onChange={(e) => setEditing({ ...editing, maxCoverage: e.target.value })}
                  className="inp"
                />
              </label>

              <div className="grid grid-cols-2 gap-x-8">
                <label className="box">
                  <span>最高投保年龄（岁）</span>
                  <input
                    type="number"
                    value={editing.ageMax}
                    onChange={(e) =>
                      setEditing({ ...editing, ageMax: Number(e.target.value) || 65 })
                    }
                    className="inp"
                  />
                </label>
                <label className="box">
                  <span>最高职业类别（1 到 6 类）</span>
                  <input
                    type="number"
                    min={1}
                    max={6}
                    value={editing.occupationMax}
                    onChange={(e) =>
                      setEditing({ ...editing, occupationMax: Number(e.target.value) || 4 })
                    }
                    className="inp"
                  />
                </label>
              </div>

              <label className="box">
                <span>产品简介</span>
                <textarea
                  rows={3}
                  value={editing.summary}
                  onChange={(e) => setEditing({ ...editing, summary: e.target.value })}
                  className="inp"
                />
              </label>

              <label className="box">
                <span>标签（逗号分隔）</span>
                <input
                  type="text"
                  value={tagsText}
                  onChange={(e) => setTagsText(e.target.value)}
                  placeholder="百万医疗，住院报销"
                  className="inp"
                />
              </label>
            </div>

            <div className="drawer-foot !justify-end">
              <button type="button" onClick={() => setEditing(null)} className="btn">
                取消
              </button>
              <button type="submit" disabled={saving} className="btn btn-solid">
                保存产品
              </button>
            </div>
          </form>
        </Drawer>
      )}
    </div>
  );
}
