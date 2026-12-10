import { useMemo, useState } from 'react';
import { CheckCircle2, FlaskConical, Plus, Trash2, X, XCircle } from 'lucide-react';
import {
  extractReferencedFields,
  formatGroupsToDsl,
  formatRuleHumanSummary,
  getFieldSchema,
} from '@/core/dsl';
import { evaluateSingleRule } from '@/core/engine';
import { FIELD_SCHEMA } from '@/core/seedData';
import type { CustomerFacts, DslClause, DslOperator, RuleRecord } from '@/core/types';

interface RuleEditorModalProps {
  open: boolean;
  initialRule: RuleRecord;
  isNew: boolean;
  onClose: () => void;
  onSave: (rule: RuleRecord) => Promise<void>;
}

const PRODUCT_TYPES = ['健康险', '重疾险', '寿险', '意外险', '防癌险'] as const;
const RULE_TYPES = ['核保规则', '投保规则'] as const;
const CONCLUSIONS = ['标准体承保', '加费承保', '除外责任', '延期承保', '拒保', '转人工'] as const;

function buildDefaultClause(): DslClause {
  return { field: '疾病', operator: '患有', value: '', value_type: 'disease_list' };
}

function buildTestFactsFromMap(testValues: Record<string, string>): CustomerFacts {
  const facts: CustomerFacts = {
    diseases: [],
    rawAnomalies: [],
    treeAnswers: {},
  };

  for (const [field, raw] of Object.entries(testValues)) {
    const val = raw.trim();
    if (!val) continue;
    switch (field) {
      case '年龄':
        facts.age = Number(val);
        break;
      case '职业类别':
        facts.occupationClass = Number(val);
        break;
      case 'BMI':
        facts.bmi = Number(val);
        break;
      case '爱好':
        facts.hobby = val;
        break;
      case '伤残等级':
        facts.disabilityGrade = Number(val);
        break;
      case '是否怀孕':
        facts.isPregnant = val as '是' | '否';
        break;
      case '孕期并发症':
        facts.pregnancyComplications = val as '是' | '否';
        break;
      case '疾病':
        facts.diseases = val.split(/[，,、\s]+/).filter(Boolean);
        break;
      case '病情等级':
        facts.diseaseGrade = Number(val);
        break;
      case '病情程度':
        facts.diseaseSeverity = val;
        break;
      case '是否服药':
        facts.onMedication = val as '是' | '否';
        break;
      case '是否有并发症':
        facts.hasComplications = val as '是' | '否';
        break;
      case '确诊年数':
        facts.diagnosisYears = Number(val);
        break;
      case '收缩压':
        facts.systolicBp = Number(val);
        break;
      case '舒张压':
        facts.diastolicBp = Number(val);
        break;
      case 'TI-RADS分级':
        facts.tiRadsGrade = Number(val);
        break;
      case '结节最大径':
        facts.noduleMaxDiameterMm = Number(val);
        break;
      case '空腹血糖':
        facts.fastingGlucose = Number(val);
        break;
      case '乙肝状态':
        facts.hbvStatus = val;
        break;
      case '肝功能正常':
        facts.liverFunctionNormal = val as '是' | '否';
        break;
      default:
        break;
    }
  }
  return facts;
}

export function RuleEditorModal({
  open,
  initialRule,
  isNew,
  onClose,
  onSave,
}: RuleEditorModalProps) {
  const [draft, setDraft] = useState<RuleRecord>(() => ({
    ...initialRule,
    andClauses: [...(initialRule.andClauses || [])],
    orClauses: [...(initialRule.orClauses || [])],
  }));
  const [testValues, setTestValues] = useState<Record<string, string>>({});
  const [errorMsg, setErrorMsg] = useState<string | null>(null);
  const [saving, setSaving] = useState(false);

  const validAndClauses = useMemo(
    () => draft.andClauses.filter((c) => c.field && String(c.value).trim() !== ''),
    [draft.andClauses]
  );
  const validOrClauses = useMemo(
    () => draft.orClauses.filter((c) => c.field && String(c.value).trim() !== ''),
    [draft.orClauses]
  );

  const referencedFields = useMemo(
    () => extractReferencedFields(validAndClauses, validOrClauses),
    [validAndClauses, validOrClauses]
  );

  const humanSummary = useMemo(
    () => formatRuleHumanSummary(validAndClauses, validOrClauses),
    [validAndClauses, validOrClauses]
  );

  const dslPreview = useMemo(
    () => formatGroupsToDsl(validAndClauses, validOrClauses),
    [validAndClauses, validOrClauses]
  );

  const selfTestResult = useMemo(() => {
    if (validAndClauses.length === 0 && validOrClauses.length === 0) {
      return null;
    }
    const testFacts = buildTestFactsFromMap(testValues);
    return evaluateSingleRule(
      { andClauses: validAndClauses, orClauses: validOrClauses },
      testFacts
    );
  }, [validAndClauses, validOrClauses, testValues]);

  if (!open) return null;

  const updateClause = (
    group: 'andClauses' | 'orClauses',
    index: number,
    patch: Partial<DslClause>
  ) => {
    setDraft((prev) => {
      const list = [...prev[group]];
      const current = list[index];
      let next: DslClause = { ...current, ...patch };
      // 字段变更时自动切换为该字段合法的默认运算符与值类型
      if (patch.field && patch.field !== current.field) {
        const schema = getFieldSchema(patch.field);
        if (schema) {
          next = {
            field: schema.name,
            operator: schema.operators[0],
            value: schema.values?.[0] ?? '',
            value_type: schema.type,
          };
        }
      }
      list[index] = next;
      return { ...prev, [group]: list };
    });
  };

  const addClause = (group: 'andClauses' | 'orClauses') => {
    setDraft((prev) => ({ ...prev, [group]: [...prev[group], buildDefaultClause()] }));
  };

  const removeClause = (group: 'andClauses' | 'orClauses', index: number) => {
    setDraft((prev) => ({
      ...prev,
      [group]: prev[group].filter((_, i) => i !== index),
    }));
  };

  const handleSave = async () => {
    setErrorMsg(null);
    if (!draft.ruleName.trim()) {
      setErrorMsg('请填写规则名称');
      return;
    }
    if (validAndClauses.length === 0 && validOrClauses.length === 0) {
      setErrorMsg('请在 AND 条件组或 OR 条件组中至少配置 1 条有效触发条件');
      return;
    }

    // 数值字段强制规范为 number
    const normalizeClauseList = (list: DslClause[]): DslClause[] =>
      list.map((c) => {
        const schema = getFieldSchema(c.field);
        if (schema?.type === 'number') {
          const n = Number(c.value);
          if (Number.isNaN(n)) {
            throw new Error(`字段「${c.field}」的比较值「${c.value}」不是有效数字`);
          }
          return { ...c, value: n, value_type: 'number' };
        }
        return { ...c, value: String(c.value).trim(), value_type: schema?.type };
      });

    try {
      const cleanAnd = normalizeClauseList(validAndClauses);
      const cleanOr = normalizeClauseList(validOrClauses);
      const conditionExpr = formatGroupsToDsl(cleanAnd, cleanOr);

      setSaving(true);
      await onSave({
        ...draft,
        ruleName: draft.ruleName.trim(),
        andClauses: cleanAnd,
        orClauses: cleanOr,
        conditionExpr,
        extraRate: draft.conclusion === '加费承保' ? draft.extraRate : null,
        exclusionParts: draft.conclusion === '除外责任' ? draft.exclusionParts.trim() : '',
        deferMonths: draft.conclusion === '延期承保' ? draft.deferMonths : null,
        description: draft.description.trim() || draft.ruleName.trim(),
      });
      onClose();
    } catch (err) {
      setErrorMsg(err instanceof Error ? err.message : String(err));
    } finally {
      setSaving(false);
    }
  };

  const renderClauseRow = (
    group: 'andClauses' | 'orClauses',
    clause: DslClause,
    idx: number
  ) => {
    const schema = getFieldSchema(clause.field);
    const operators: DslOperator[] = schema?.operators || ['等于', '大于等于', '小于等于', '患有'];

    return (
      <div key={`${group}-${idx}`} className="grid grid-cols-12 gap-2 items-center">
        <select
          value={clause.field}
          onChange={(e) => updateClause(group, idx, { field: e.target.value })}
          className="col-span-4 px-2 py-1.5 text-xs rounded border border-slate-300 bg-white"
        >
          {FIELD_SCHEMA.map((f) => (
            <option key={f.name} value={f.name}>
              {f.name}（{f.category}）
            </option>
          ))}
        </select>

        <select
          value={clause.operator}
          onChange={(e) =>
            updateClause(group, idx, { operator: e.target.value as DslOperator })
          }
          className="col-span-3 px-2 py-1.5 text-xs rounded border border-slate-300 bg-white"
        >
          {operators.map((op) => (
            <option key={op} value={op}>
              {op}
            </option>
          ))}
        </select>

        <div className="col-span-4">
          {schema?.values && schema.values.length > 0 ? (
            <select
              value={String(clause.value)}
              onChange={(e) => updateClause(group, idx, { value: e.target.value })}
              className="w-full px-2 py-1.5 text-xs rounded border border-slate-300 bg-white"
            >
              <option value="">请选择</option>
              {schema.values.map((v) => (
                <option key={v} value={v}>
                  {v}
                </option>
              ))}
            </select>
          ) : (
            <input
              type={schema?.type === 'number' ? 'number' : 'text'}
              step={schema?.type === 'number' ? 'any' : undefined}
              value={String(clause.value)}
              onChange={(e) => updateClause(group, idx, { value: e.target.value })}
              placeholder={schema?.type === 'number' ? `数值 (${schema.unit || ''})` : '输入标准值'}
              className="w-full px-2 py-1.5 text-xs rounded border border-slate-300 tabular-nums"
            />
          )}
        </div>

        <button
          type="button"
          onClick={() => removeClause(group, idx)}
          className="col-span-1 p-1.5 text-slate-400 hover:text-rose-600 flex justify-center"
          aria-label="删除条件"
        >
          <Trash2 className="w-3.5 h-3.5" />
        </button>
      </div>
    );
  };

  return (
    <div
      className="fixed inset-0 z-50 bg-slate-950/40 flex items-center justify-center p-4"
      onClick={(e) => {
        if (e.target === e.currentTarget) onClose();
      }}
    >
      <div className="bg-white rounded-xl border border-slate-200 w-full max-w-5xl max-h-[90vh] flex flex-col overflow-hidden">
        {/* 顶栏 */}
        <div className="px-6 py-4 border-b border-slate-200 flex items-center justify-between">
          <div>
            <h2 className="text-base font-semibold text-slate-900">
              {isNew ? '新建核保规则' : `编辑核保规则 · ${draft.ruleCode}`}
            </h2>
            <p className="text-xs text-slate-500 mt-0.5">
              无代码可视化规则配置 · 保存后即时同步本地 SQLite 并对前台预核保生效
            </p>
          </div>
          <button
            type="button"
            onClick={onClose}
            className="p-1.5 rounded-lg text-slate-500 hover:bg-slate-100"
          >
            <X className="w-4 h-4" />
          </button>
        </div>

        {/* 主体左右双栏（1:1 对齐 Slide 33 结构） */}
        <div className="flex-1 overflow-y-auto p-6 grid grid-cols-1 lg:grid-cols-12 gap-6">
          {/* 左栏 7 列：基本信息 + AND 条件组 + OR 条件组 */}
          <div className="lg:col-span-7 space-y-5 text-xs">
            <section className="border border-slate-200 rounded-lg p-4 space-y-3.5">
              <div className="font-semibold text-slate-900">基本信息</div>
              <div className="grid grid-cols-2 gap-3">
                <label className="block">
                  <span className="text-slate-600">规则编号</span>
                  <input
                    type="text"
                    value={draft.ruleCode}
                    disabled={!isNew}
                    onChange={(e) => setDraft({ ...draft, ruleCode: e.target.value })}
                    className="mt-1 w-full px-2.5 py-1.5 rounded border border-slate-300 font-mono disabled:bg-slate-100 disabled:text-slate-500"
                  />
                </label>
                <label className="block">
                  <span className="text-slate-600">规则名称 *</span>
                  <input
                    type="text"
                    value={draft.ruleName}
                    onChange={(e) => setDraft({ ...draft, ruleName: e.target.value })}
                    placeholder="如：高血压2级及以上加费承保规则"
                    className="mt-1 w-full px-2.5 py-1.5 rounded border border-slate-300"
                  />
                </label>
                <label className="block">
                  <span className="text-slate-600">适用产品类型 *</span>
                  <select
                    value={draft.productType}
                    onChange={(e) => setDraft({ ...draft, productType: e.target.value })}
                    className="mt-1 w-full px-2.5 py-1.5 rounded border border-slate-300 bg-white"
                  >
                    {PRODUCT_TYPES.map((t) => (
                      <option key={t} value={t}>
                        {t}
                      </option>
                    ))}
                  </select>
                </label>
                <label className="block">
                  <span className="text-slate-600">规则类型</span>
                  <select
                    value={draft.ruleType}
                    onChange={(e) => setDraft({ ...draft, ruleType: e.target.value })}
                    className="mt-1 w-full px-2.5 py-1.5 rounded border border-slate-300 bg-white"
                  >
                    {RULE_TYPES.map((t) => (
                      <option key={t} value={t}>
                        {t}
                      </option>
                    ))}
                  </select>
                </label>
                <label className="block">
                  <span className="text-slate-600">优先级（数字越小越优先）</span>
                  <input
                    type="number"
                    min={1}
                    max={999}
                    value={draft.priority}
                    onChange={(e) => setDraft({ ...draft, priority: Number(e.target.value) || 10 })}
                    className="mt-1 w-full px-2.5 py-1.5 rounded border border-slate-300 tabular-nums"
                  />
                </label>
                <label className="block">
                  <span className="text-slate-600">核保结论 *</span>
                  <select
                    value={draft.conclusion}
                    onChange={(e) => setDraft({ ...draft, conclusion: e.target.value })}
                    className="mt-1 w-full px-2.5 py-1.5 rounded border border-slate-300 bg-white"
                  >
                    {CONCLUSIONS.map((c) => (
                      <option key={c} value={c}>
                        {c}
                      </option>
                    ))}
                  </select>
                </label>
              </div>

              {/* 结论动态参数 */}
              {draft.conclusion === '加费承保' && (
                <label className="block">
                  <span className="text-slate-600">加费比例 (%)</span>
                  <input
                    type="number"
                    min={0}
                    max={500}
                    step="1"
                    value={draft.extraRate ?? ''}
                    onChange={(e) =>
                      setDraft({
                        ...draft,
                        extraRate: e.target.value === '' ? null : Number(e.target.value),
                      })
                    }
                    placeholder="如 20 表示加费 20%"
                    className="mt-1 w-48 px-2.5 py-1.5 rounded border border-slate-300 tabular-nums"
                  />
                </label>
              )}
              {draft.conclusion === '除外责任' && (
                <label className="block">
                  <span className="text-slate-600">除外部位（逗号分隔）</span>
                  <input
                    type="text"
                    value={draft.exclusionParts}
                    onChange={(e) => setDraft({ ...draft, exclusionParts: e.target.value })}
                    placeholder="如：脂肪肝及其并发症"
                    className="mt-1 w-full px-2.5 py-1.5 rounded border border-slate-300"
                  />
                </label>
              )}
              {draft.conclusion === '延期承保' && (
                <label className="block">
                  <span className="text-slate-600">延期月数</span>
                  <input
                    type="number"
                    min={1}
                    max={120}
                    value={draft.deferMonths ?? ''}
                    onChange={(e) =>
                      setDraft({
                        ...draft,
                        deferMonths: e.target.value === '' ? null : Number(e.target.value),
                      })
                    }
                    placeholder="如 6 表示延期 6 个月"
                    className="mt-1 w-48 px-2.5 py-1.5 rounded border border-slate-300 tabular-nums"
                  />
                </label>
              )}
            </section>

            {/* 触发条件双组配置 */}
            <section className="border border-slate-200 rounded-lg p-4 space-y-4">
              <div>
                <div className="font-semibold text-slate-900">触发条件配置</div>
                <p className="text-[11px] text-slate-500 mt-0.5">
                  AND 组内全部满足，OR 组内任一满足；两组同时配置时需同时成立才命中
                </p>
              </div>

              {/* AND 条件组 */}
              <div className="p-3 rounded-lg bg-[#F8FAFC] border border-slate-200 space-y-2.5">
                <div className="flex items-center justify-between">
                  <span className="font-medium text-[#0F4C81]">
                    AND 条件组（全部满足 · {draft.andClauses.length} 条）
                  </span>
                  <button
                    type="button"
                    onClick={() => addClause('andClauses')}
                    className="inline-flex items-center gap-1 px-2 py-1 rounded border border-[#0F4C81]/40 bg-white text-[#0F4C81] hover:bg-[#0F4C81] hover:text-white transition"
                  >
                    <Plus className="w-3 h-3" />
                    添加条件
                  </button>
                </div>
                {draft.andClauses.length === 0 ? (
                  <div className="text-[11px] text-slate-400">未配置 AND 条件（可仅用 OR 组）</div>
                ) : (
                  <div className="space-y-2">
                    {draft.andClauses.map((cl, idx) => renderClauseRow('andClauses', cl, idx))}
                  </div>
                )}
              </div>

              {/* OR 条件组 */}
              <div className="p-3 rounded-lg bg-[#F8FAFC] border border-slate-200 space-y-2.5">
                <div className="flex items-center justify-between">
                  <span className="font-medium text-amber-800">
                    OR 条件组（任一满足，可留空 · {draft.orClauses.length} 条）
                  </span>
                  <button
                    type="button"
                    onClick={() => addClause('orClauses')}
                    className="inline-flex items-center gap-1 px-2 py-1 rounded border border-amber-300 bg-white text-amber-800 hover:bg-amber-50 transition"
                  >
                    <Plus className="w-3 h-3" />
                    添加条件
                  </button>
                </div>
                {draft.orClauses.length === 0 ? (
                  <div className="text-[11px] text-slate-400">未启用 OR 条件组</div>
                ) : (
                  <div className="space-y-2">
                    {draft.orClauses.map((cl, idx) => renderClauseRow('orClauses', cl, idx))}
                  </div>
                )}
              </div>
            </section>
          </div>

          {/* 右栏 5 列：条件自测（自然语言预览 + 交互式实测沙箱） + 核保描述 */}
          <div className="lg:col-span-5 space-y-5 text-xs">
            <section className="border border-slate-200 rounded-lg p-4 space-y-3 bg-[#F8FAFC]">
              <div className="flex items-center justify-between">
                <span className="font-semibold text-slate-900 flex items-center gap-1.5">
                  <FlaskConical className="w-3.5 h-3.5 text-[#0F4C81]" />
                  条件自测与自然语言预览
                </span>
                <span className="text-[11px] text-slate-500">
                  引用 {referencedFields.length} 个索引字段
                </span>
              </div>

              {referencedFields.length > 0 && (
                <div className="flex flex-wrap gap-1.5">
                  {referencedFields.map((f) => (
                    <span
                      key={f}
                      className="px-2 py-0.5 rounded bg-white border border-slate-200 text-slate-700 font-medium text-[11px]"
                    >
                      {f}
                    </span>
                  ))}
                </div>
              )}

              <div className="p-3 rounded-md bg-white border border-slate-200 space-y-1.5">
                <div className="text-slate-800 leading-relaxed">{humanSummary}</div>
                {dslPreview && (
                  <div className="text-[11px] font-mono text-slate-500 pt-1 border-t border-slate-100 break-all">
                    DSL：{dslPreview}
                  </div>
                )}
              </div>

              {/* 交互式输入自测 */}
              {referencedFields.length > 0 && (
                <div className="space-y-2 pt-2 border-t border-slate-200">
                  <div className="text-[11px] font-medium text-slate-600">
                    输入样本值实时校验命中结果（仅测试本规则）：
                  </div>
                  <div className="grid grid-cols-2 gap-2">
                    {referencedFields.map((field) => {
                      const schema = getFieldSchema(field);
                      return (
                        <label key={field} className="block">
                          <span className="text-[11px] text-slate-500">{field}</span>
                          {schema?.values && schema.values.length > 0 ? (
                            <select
                              value={testValues[field] || ''}
                              onChange={(e) =>
                                setTestValues((prev) => ({ ...prev, [field]: e.target.value }))
                              }
                              className="mt-0.5 w-full px-2 py-1 rounded border border-slate-300 bg-white text-xs"
                            >
                              <option value="">不填</option>
                              {schema.values.map((v) => (
                                <option key={v} value={v}>
                                  {v}
                                </option>
                              ))}
                            </select>
                          ) : (
                            <input
                              type={schema?.type === 'number' ? 'number' : 'text'}
                              step="any"
                              value={testValues[field] || ''}
                              onChange={(e) =>
                                setTestValues((prev) => ({ ...prev, [field]: e.target.value }))
                              }
                              placeholder={field === '疾病' ? '如 高血压' : '输入测试值'}
                              className="mt-0.5 w-full px-2 py-1 rounded border border-slate-300 bg-white text-xs tabular-nums"
                            />
                          )}
                        </label>
                      );
                    })}
                  </div>

                  {selfTestResult && (
                    <div
                      className={`p-2.5 rounded-md border flex items-start gap-2 text-xs ${
                        selfTestResult.matched
                          ? 'bg-emerald-50 border-emerald-200 text-emerald-900'
                          : 'bg-white border-slate-200 text-slate-600'
                      }`}
                    >
                      {selfTestResult.matched ? (
                        <CheckCircle2 className="w-4 h-4 text-emerald-600 shrink-0 mt-0.5" />
                      ) : (
                        <XCircle className="w-4 h-4 text-slate-400 shrink-0 mt-0.5" />
                      )}
                      <div>
                        <div className="font-medium">
                          {selfTestResult.matched
                            ? `命中本规则 → ${draft.conclusion}`
                            : '当前样本未命中本规则'}
                        </div>
                        {selfTestResult.matched && selfTestResult.hitFacts.length > 0 && (
                          <div className="text-[11px] mt-0.5 opacity-90">
                            命中要素：{selfTestResult.hitFacts.join('，')}
                          </div>
                        )}
                      </div>
                    </div>
                  )}
                </div>
              )}
            </section>

            {/* 核保描述 */}
            <section className="border border-slate-200 rounded-lg p-4 space-y-2">
              <label className="block">
                <span className="font-semibold text-slate-900">核保描述（展示于客户端依据与 PDF 报告）</span>
                <textarea
                  rows={4}
                  value={draft.description}
                  onChange={(e) => setDraft({ ...draft, description: e.target.value })}
                  placeholder="例如：BMI在27到32之间，加费承保，加费比例15%。"
                  className="mt-2 w-full px-3 py-2 rounded-md border border-slate-300 text-xs leading-relaxed"
                />
              </label>
            </section>
          </div>
        </div>

        {/* 底部操作条 */}
        <div className="px-6 py-3.5 border-t border-slate-200 bg-[#F8FAFC] flex items-center justify-between gap-4">
          <div className="text-xs text-rose-700">{errorMsg}</div>
          <div className="flex items-center gap-2.5">
            <button
              type="button"
              onClick={onClose}
              className="px-4 py-2 rounded-lg text-xs border border-slate-300 bg-white text-slate-700 hover:bg-slate-50"
            >
              取消
            </button>
            <button
              type="button"
              disabled={saving}
              onClick={handleSave}
              className="px-4 py-2 rounded-lg text-xs font-medium bg-[#0F4C81] text-white hover:bg-[#0B3B66] disabled:opacity-50"
            >
              保存并立即生效
            </button>
          </div>
        </div>
      </div>
    </div>
  );
}
