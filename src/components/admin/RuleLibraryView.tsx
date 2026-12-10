import { useMemo, useRef, useState } from 'react';
import {
  Download,
  FileJson,
  FileSpreadsheet,
  Pencil,
  Plus,
  RotateCcw,
  Search,
  Trash2,
  Upload,
} from 'lucide-react';
import { filterRules, generateNextRuleCode } from '@/core/adminHelpers';
import { formatRuleHumanSummary } from '@/core/dsl';
import {
  exportRulesToExcelBytes,
  parseRulesFromExcelBuffer,
  reconcileImportedRules,
} from '@/core/excelCodec';
import { exportRulesToJsonPack, parseRulesFromJsonText } from '@/core/jsonRuleCodec';
import type { RuleRecord } from '@/core/types';
import { ConclusionBadge } from '../ConclusionBadge';
import { RuleEditorModal } from './RuleEditorModal';

interface RuleLibraryViewProps {
  rules: RuleRecord[];
  onSaveRule: (rule: RuleRecord) => Promise<void>;
  onToggleRule: (ruleCode: string, enabled: boolean) => Promise<void>;
  onDeleteRule: (ruleCode: string) => Promise<void>;
  onImportMerge: (rules: RuleRecord[]) => Promise<void>;
  onReplaceAll: (rules: RuleRecord[]) => Promise<void>;
  onResetSeed: () => Promise<void>;
}

const PAGE_SIZE = 20;

export function RuleLibraryView({
  rules,
  onSaveRule,
  onToggleRule,
  onDeleteRule,
  onImportMerge,
  onReplaceAll,
  onResetSeed,
}: RuleLibraryViewProps) {
  const [query, setQuery] = useState('');
  const [productType, setProductType] = useState('全部');
  const [ruleType, setRuleType] = useState('全部');
  const [conclusion, setConclusion] = useState('全部');
  const [status, setStatus] = useState<'all' | 'enabled' | 'disabled'>('all');
  const [page, setPage] = useState(1);

  const [editorRule, setEditorRule] = useState<RuleRecord | null>(null);
  const [editorIsNew, setEditorIsNew] = useState(false);

  const [importMode, setImportMode] = useState<'merge' | 'replace'>('merge');
  const [feedback, setFeedback] = useState<{ ok: boolean; text: string } | null>(null);

  const excelInputRef = useRef<HTMLInputElement | null>(null);
  const jsonInputRef = useRef<HTMLInputElement | null>(null);

  const filtered = useMemo(
    () => filterRules(rules, { query, productType, ruleType, conclusion, status }),
    [rules, query, productType, ruleType, conclusion, status]
  );

  const totalPages = Math.max(1, Math.ceil(filtered.length / PAGE_SIZE));
  const safePage = Math.min(page, totalPages);
  const pageRows = filtered.slice((safePage - 1) * PAGE_SIZE, safePage * PAGE_SIZE);

  const handleCreateRule = () => {
    setEditorIsNew(true);
    setEditorRule({
      ruleCode: generateNextRuleCode(rules),
      source: 'custom',
      sourceExcelRow: null,
      ruleName: '',
      productType: '健康险',
      ruleType: '核保规则',
      priority: 10,
      conditionExpr: '',
      andClauses: [{ field: '疾病', operator: '患有', value: '', value_type: 'disease_list' }],
      orClauses: [],
      conclusion: '加费承保',
      extraRate: 15,
      exclusionParts: '',
      deferMonths: null,
      description: '',
      enabled: true,
      updatedAt: '',
    });
  };

  const handleExportExcel = () => {
    const bytes = exportRulesToExcelBytes(filtered);
    const blob = new Blob([new Uint8Array(bytes)], {
      type: 'application/vnd.openxmlformats-officedocument.spreadsheetml.sheet',
    });
    const url = URL.createObjectURL(blob);
    const a = document.createElement('a');
    a.href = url;
    a.download = `underlens_rules_${new Date().toISOString().slice(0, 10)}.xlsx`;
    a.click();
    URL.revokeObjectURL(url);
    setFeedback({ ok: true, text: `已按标准 10 列模板导出 ${filtered.length} 条规则 Excel。` });
  };

  const handleExportJson = () => {
    const text = exportRulesToJsonPack(rules);
    const blob = new Blob([text], { type: 'application/json;charset=utf-8' });
    const url = URL.createObjectURL(blob);
    const a = document.createElement('a');
    a.href = url;
    a.download = `underlens_rule_pack_${new Date().toISOString().slice(0, 10)}.json`;
    a.click();
    URL.revokeObjectURL(url);
    setFeedback({ ok: true, text: `已导出全量 ${rules.length} 条结构化 JSON 规则包。` });
  };

  const handleExcelFile = async (file: File | undefined) => {
    if (!file) return;
    try {
      const buf = await file.arrayBuffer();
      const res = parseRulesFromExcelBuffer(buf, 'UW-XLS');
      if (res.rules.length === 0) {
        setFeedback({
          ok: false,
          text: `Excel 导入失败：${res.errors.map((e) => `第${e.rowNumber}行 ${e.message}`).slice(0, 3).join('；')}`,
        });
        return;
      }
      const merged = reconcileImportedRules(rules, res.rules);
      if (importMode === 'replace') {
        await onReplaceAll(merged.rules);
      } else {
        await onImportMerge(merged.rules);
      }
      const collapsedNote =
        merged.collapsed > 0 ? `，合并文件内重复 ${merged.collapsed} 行` : '';
      const errNote =
        res.errors.length > 0 ? `（跳过 ${res.errors.length} 行错误，首条：第${res.errors[0].rowNumber}行 ${res.errors[0].message}）` : '';
      setFeedback({
        ok: true,
        text: `Excel ${importMode === 'replace' ? '整库替换' : '增量导入'}成功：更新 ${merged.updated} 条，新增 ${merged.added} 条${collapsedNote}${errNote}`,
      });
    } catch (err) {
      setFeedback({ ok: false, text: `读取 Excel 异常：${err instanceof Error ? err.message : String(err)}` });
    } finally {
      if (excelInputRef.current) excelInputRef.current.value = '';
    }
  };

  const handleJsonFile = async (file: File | undefined) => {
    if (!file) return;
    try {
      const text = await file.text();
      const res = parseRulesFromJsonText(text);
      if (res.rules.length === 0) {
        setFeedback({
          ok: false,
          text: `JSON 热替换失败：${res.errors[0]?.message || '无有效规则'}`,
        });
        return;
      }
      if (importMode === 'replace') {
        await onReplaceAll(res.rules);
      } else {
        await onImportMerge(res.rules);
      }
      setFeedback({
        ok: true,
        text: `JSON ${importMode === 'replace' ? '整库热替换' : '增量合并'}成功：应用 ${res.rules.length} 条规则，前台已即时生效。`,
      });
    } catch (err) {
      setFeedback({ ok: false, text: `读取 JSON 异常：${err instanceof Error ? err.message : String(err)}` });
    } finally {
      if (jsonInputRef.current) jsonInputRef.current.value = '';
    }
  };

  return (
    <div className="space-y-4">
      {/* 标题与热替换工具条 */}
      <div className="flex flex-wrap items-start justify-between gap-3">
        <div>
          <h1 className="text-lg font-semibold text-slate-900">无代码核保规则库</h1>
          <p className="text-xs text-slate-500 mt-0.5">
            共 {rules.length} 条规则（筛选命中 {filtered.length} 条）· 支持可视化 AND/OR 编排、Excel 模板导入导出及 JSON 热替换
          </p>
        </div>

        <div className="flex flex-wrap items-center gap-2 text-xs">
          <select
            value={importMode}
            onChange={(e) => setImportMode(e.target.value as 'merge' | 'replace')}
            className="px-2.5 py-1.5 rounded-md border border-slate-300 bg-white text-slate-700"
            title="选择导入模式"
          >
            <option value="merge">导入模式：增量合并</option>
            <option value="replace">导入模式：整库覆盖热替换</option>
          </select>

          <input
            ref={excelInputRef}
            type="file"
            accept=".xlsx,.xls"
            className="hidden"
            onChange={(e) => handleExcelFile(e.target.files?.[0])}
          />
          <button
            type="button"
            onClick={() => excelInputRef.current?.click()}
            className="inline-flex items-center gap-1 px-2.5 py-1.5 rounded-md border border-slate-300 bg-white text-slate-700 hover:bg-slate-50"
          >
            <Upload className="w-3.5 h-3.5 text-emerald-700" />
            导入 Excel
          </button>
          <button
            type="button"
            onClick={handleExportExcel}
            className="inline-flex items-center gap-1 px-2.5 py-1.5 rounded-md border border-slate-300 bg-white text-slate-700 hover:bg-slate-50"
          >
            <FileSpreadsheet className="w-3.5 h-3.5 text-emerald-700" />
            导出 Excel
          </button>

          <input
            ref={jsonInputRef}
            type="file"
            accept=".json"
            className="hidden"
            onChange={(e) => handleJsonFile(e.target.files?.[0])}
          />
          <button
            type="button"
            onClick={() => jsonInputRef.current?.click()}
            className="inline-flex items-center gap-1 px-2.5 py-1.5 rounded-md border border-slate-300 bg-white text-slate-700 hover:bg-slate-50"
          >
            <FileJson className="w-3.5 h-3.5 text-[#0F4C81]" />
            导入 JSON
          </button>
          <button
            type="button"
            onClick={handleExportJson}
            className="inline-flex items-center gap-1 px-2.5 py-1.5 rounded-md border border-slate-300 bg-white text-slate-700 hover:bg-slate-50"
          >
            <Download className="w-3.5 h-3.5 text-[#0F4C81]" />
            导出 JSON
          </button>

          <button
            type="button"
            onClick={async () => {
              if (window.confirm('确认将规则库恢复为 677 条清洗基线（会清除手工改动）吗？')) {
                await onResetSeed();
                setFeedback({ ok: true, text: '已恢复至 677 条清洗基线规则库。' });
              }
            }}
            className="inline-flex items-center gap-1 px-2.5 py-1.5 rounded-md border border-slate-300 bg-white text-slate-600 hover:bg-slate-50"
            title="重置为 677 条清洗基线"
          >
            <RotateCcw className="w-3.5 h-3.5" />
            重置基线
          </button>

          <button
            type="button"
            onClick={handleCreateRule}
            className="inline-flex items-center gap-1 px-3 py-1.5 rounded-md bg-[#0F4C81] text-white font-medium hover:bg-[#0B3B66]"
          >
            <Plus className="w-3.5 h-3.5" />
            新建规则
          </button>
        </div>
      </div>

      {feedback && (
        <div
          className={`px-3.5 py-2.5 rounded-lg border text-xs flex items-center justify-between ${
            feedback.ok
              ? 'bg-emerald-50 border-emerald-200 text-emerald-900'
              : 'bg-rose-50 border-rose-200 text-rose-900'
          }`}
        >
          <span>{feedback.text}</span>
          <button
            type="button"
            onClick={() => setFeedback(null)}
            className="text-[11px] underline ml-4"
          >
            关闭
          </button>
        </div>
      )}

      {/* 筛选栏（对齐 Slide 32） */}
      <div className="bg-white border border-slate-200 rounded-lg p-3 flex flex-wrap items-center gap-2.5 text-xs">
        <div className="relative flex-1 min-w-[220px]">
          <Search className="w-3.5 h-3.5 text-slate-400 absolute left-2.5 top-1/2 -translate-y-1/2" />
          <input
            type="text"
            value={query}
            onChange={(e) => {
              setQuery(e.target.value);
              setPage(1);
            }}
            placeholder="搜索规则编号 / 规则名称 / 条件 / 描述…"
            className="w-full pl-8 pr-3 py-1.5 rounded-md border border-slate-300 focus:outline-none focus:border-[#0F4C81]"
          />
        </div>

        <select
          value={productType}
          onChange={(e) => {
            setProductType(e.target.value);
            setPage(1);
          }}
          className="px-2.5 py-1.5 rounded-md border border-slate-300 bg-white"
        >
          <option value="全部">全部产品类型</option>
          <option value="健康险">健康险</option>
          <option value="重疾险">重疾险</option>
          <option value="寿险">寿险</option>
          <option value="意外险">意外险</option>
          <option value="防癌险">防癌险</option>
        </select>

        <select
          value={ruleType}
          onChange={(e) => {
            setRuleType(e.target.value);
            setPage(1);
          }}
          className="px-2.5 py-1.5 rounded-md border border-slate-300 bg-white"
        >
          <option value="全部">全部规则类型</option>
          <option value="核保规则">核保规则</option>
          <option value="投保规则">投保规则</option>
        </select>

        <select
          value={conclusion}
          onChange={(e) => {
            setConclusion(e.target.value);
            setPage(1);
          }}
          className="px-2.5 py-1.5 rounded-md border border-slate-300 bg-white"
        >
          <option value="全部">全部核保结论</option>
          <option value="标准体承保">标准体承保</option>
          <option value="加费承保">加费承保</option>
          <option value="除外责任">除外责任</option>
          <option value="延期承保">延期承保</option>
          <option value="拒保">拒保</option>
          <option value="转人工">转人工</option>
        </select>

        <select
          value={status}
          onChange={(e) => {
            setStatus(e.target.value as 'all' | 'enabled' | 'disabled');
            setPage(1);
          }}
          className="px-2.5 py-1.5 rounded-md border border-slate-300 bg-white"
        >
          <option value="all">全部状态</option>
          <option value="enabled">仅已启用</option>
          <option value="disabled">仅已停用</option>
        </select>
      </div>

      {/* 规则数据表 */}
      <div className="bg-white border border-slate-200 rounded-lg overflow-hidden">
        <div className="overflow-x-auto">
          <table className="w-full text-xs text-left">
            <thead className="bg-[#F8FAFC] border-b border-slate-200 text-slate-500">
              <tr>
                <th className="px-3.5 py-2.5 font-medium">编号</th>
                <th className="px-3.5 py-2.5 font-medium">规则名称</th>
                <th className="px-3.5 py-2.5 font-medium">核保结论</th>
                <th className="px-3.5 py-2.5 font-medium">优先级</th>
                <th className="px-3.5 py-2.5 font-medium">产品类型</th>
                <th className="px-3.5 py-2.5 font-medium">触发条件</th>
                <th className="px-3.5 py-2.5 font-medium">状态</th>
                <th className="px-3.5 py-2.5 font-medium text-right">操作</th>
              </tr>
            </thead>
            <tbody className="divide-y divide-slate-100 tabular-nums">
              {pageRows.length === 0 ? (
                <tr>
                  <td colSpan={8} className="px-4 py-10 text-center text-slate-400">
                    无符合筛选条件的规则
                  </td>
                </tr>
              ) : (
                pageRows.map((r) => (
                  <tr
                    key={r.ruleCode}
                    className={`hover:bg-slate-50/80 ${!r.enabled ? 'opacity-55' : ''}`}
                  >
                    <td className="px-3.5 py-2.5 font-mono text-slate-600 whitespace-nowrap">
                      {r.ruleCode}
                    </td>
                    <td className="px-3.5 py-2.5">
                      <div className="font-medium text-slate-900 max-w-[220px] truncate" title={r.ruleName}>
                        {r.ruleName}
                      </div>
                      <div className="text-[11px] text-slate-400 max-w-[220px] truncate" title={r.description}>
                        {r.description}
                      </div>
                    </td>
                    <td className="px-3.5 py-2.5 whitespace-nowrap">
                      <div className="flex flex-col items-start gap-0.5">
                        <ConclusionBadge conclusion={r.conclusion} />
                        {r.extraRate !== null && (
                          <span className="text-[10px] text-amber-700">+{r.extraRate}%</span>
                        )}
                        {r.exclusionParts && (
                          <span className="text-[10px] text-sky-700 max-w-[120px] truncate" title={r.exclusionParts}>
                            {r.exclusionParts}
                          </span>
                        )}
                      </div>
                    </td>
                    <td className="px-3.5 py-2.5 text-slate-700">{r.priority}</td>
                    <td className="px-3.5 py-2.5 whitespace-nowrap text-slate-700">
                      {r.productType}
                      <div className="text-[10px] text-slate-400">{r.ruleType}</div>
                    </td>
                    <td className="px-3.5 py-2.5 max-w-[300px]">
                      <div className="text-slate-700 truncate" title={r.conditionExpr}>
                        {r.conditionExpr}
                      </div>
                      <div
                        className="text-[11px] text-slate-400 truncate"
                        title={formatRuleHumanSummary(r.andClauses, r.orClauses)}
                      >
                        {formatRuleHumanSummary(r.andClauses, r.orClauses)}
                      </div>
                    </td>
                    <td className="px-3.5 py-2.5 whitespace-nowrap">
                      <button
                        type="button"
                        onClick={() => onToggleRule(r.ruleCode, !r.enabled)}
                        className={`px-2 py-0.5 rounded text-[11px] font-medium border ${
                          r.enabled
                            ? 'bg-emerald-50 border-emerald-200 text-emerald-800'
                            : 'bg-slate-100 border-slate-200 text-slate-500'
                        }`}
                      >
                        {r.enabled ? '启用' : '停用'}
                      </button>
                    </td>
                    <td className="px-3.5 py-2.5 whitespace-nowrap text-right space-x-2">
                      <button
                        type="button"
                        onClick={() => {
                          setEditorIsNew(false);
                          setEditorRule(r);
                        }}
                        className="inline-flex items-center gap-0.5 text-[#0F4C81] hover:underline"
                      >
                        <Pencil className="w-3 h-3" />
                        编辑
                      </button>
                      <button
                        type="button"
                        onClick={() => {
                          if (window.confirm(`确认删除规则 ${r.ruleCode}（${r.ruleName}）吗？`)) {
                            onDeleteRule(r.ruleCode);
                          }
                        }}
                        className="inline-flex items-center gap-0.5 text-rose-600 hover:underline"
                      >
                        <Trash2 className="w-3 h-3" />
                        删除
                      </button>
                    </td>
                  </tr>
                ))
              )}
            </tbody>
          </table>
        </div>

        {/* 分页条 */}
        <div className="px-4 py-2.5 border-t border-slate-200 bg-[#F8FAFC] flex items-center justify-between text-xs text-slate-600 tabular-nums">
          <span>
            第 {safePage} / {totalPages} 页 · 显示 {pageRows.length} / {filtered.length} 条
          </span>
          <div className="flex items-center gap-1.5">
            <button
              type="button"
              disabled={safePage <= 1}
              onClick={() => setPage((p) => Math.max(1, p - 1))}
              className="px-2.5 py-1 rounded border border-slate-300 bg-white disabled:opacity-40 hover:bg-slate-50"
            >
              上一页
            </button>
            <button
              type="button"
              disabled={safePage >= totalPages}
              onClick={() => setPage((p) => Math.min(totalPages, p + 1))}
              className="px-2.5 py-1 rounded border border-slate-300 bg-white disabled:opacity-40 hover:bg-slate-50"
            >
              下一页
            </button>
          </div>
        </div>
      </div>

      {editorRule && (
        <RuleEditorModal
          open={true}
          initialRule={editorRule}
          isNew={editorIsNew}
          onClose={() => setEditorRule(null)}
          onSave={async (saved) => {
            await onSaveRule(saved);
            setFeedback({
              ok: true,
              text: `规则 ${saved.ruleCode}（${saved.ruleName}）已保存并即时生效。`,
            });
          }}
        />
      )}
    </div>
  );
}
