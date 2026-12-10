import * as XLSX from 'xlsx';
import { formatGroupsToDsl, parseConditionExpr } from './dsl';
import type { RuleRecord } from './types';

export const EXCEL_TEMPLATE_HEADERS = [
  '规则名称*',
  '适用产品类型*',
  '规则类型',
  '优先级',
  '命中条件*',
  '核保结论*',
  '加费比例(%)',
  '除外部位',
  '延期月数',
  '核保描述',
] as const;

export const EXCEL_TEMPLATE_HINTS = [
  '必填，规则名称',
  '必填，寿险/健康险/重疾险/意外险',
  '投保规则/核保规则',
  '数字，默认10，越小优先级越高',
  '必填，自然语言描述，多条件用"且"(AND)或"或"(OR)连接。如: 疾病患有高血压 且 病情等级等于3',
  '必填，标准体承保/加费承保/除外责任/延期承保/拒保',
  '加费承保时填写，如20表示20%',
  '除外责任时填写，逗号分隔，如: 左肾,右肾',
  '延期承保时填写，月数',
  '核保描述，展示给用户的说明文字',
] as const;

export interface ExcelImportResult {
  rules: RuleRecord[];
  errors: Array<{ rowNumber: number; message: string }>;
  skippedHintRows: number;
}

/**
 * 将规则列表导出为与 rule_template_规则模版.xlsx 1:1 字段对齐的二进制工作簿
 */
export function exportRulesToExcelBytes(rules: RuleRecord[]): Uint8Array {
  const aoa: Array<Array<string | number>> = [
    [...EXCEL_TEMPLATE_HEADERS],
    [...EXCEL_TEMPLATE_HINTS],
  ];

  for (const r of rules) {
    const expr = r.conditionExpr || formatGroupsToDsl(r.andClauses, r.orClauses);
    aoa.push([
      r.ruleName,
      r.productType,
      r.ruleType || '核保规则',
      r.priority ?? 10,
      expr,
      r.conclusion,
      r.extraRate ?? '',
      r.exclusionParts || '',
      r.deferMonths ?? '',
      r.description || '',
    ]);
  }

  const ws = XLSX.utils.aoa_to_sheet(aoa);
  ws['!cols'] = [
    { wch: 36 },
    { wch: 14 },
    { wch: 12 },
    { wch: 10 },
    { wch: 44 },
    { wch: 14 },
    { wch: 14 },
    { wch: 26 },
    { wch: 12 },
    { wch: 44 },
  ];
  const wb = XLSX.utils.book_new();
  XLSX.utils.book_append_sheet(wb, ws, '规则导入模板');
  const out = XLSX.write(wb, { type: 'array', bookType: 'xlsx' }) as ArrayBuffer;
  return new Uint8Array(out);
}

/**
 * 解析按 rule_template_规则模版.xlsx 填写的 Excel 文件并严格校验每条 DSL
 */
export function parseRulesFromExcelBuffer(
  buffer: ArrayBuffer | Uint8Array,
  codePrefix = 'UW-IMP'
): ExcelImportResult {
  const wb = XLSX.read(buffer, { type: 'array' });
  const firstSheet = wb.SheetNames[0];
  if (!firstSheet) {
    return {
      rules: [],
      errors: [{ rowNumber: 1, message: 'Excel 工作簿不含任何工作表' }],
      skippedHintRows: 0,
    };
  }

  const ws = wb.Sheets[firstSheet];
  const rows = XLSX.utils.sheet_to_json<Array<string | number | undefined>>(ws, {
    header: 1,
    defval: '',
  });

  if (rows.length < 2) {
    return {
      rules: [],
      errors: [{ rowNumber: 1, message: '表格缺少数据行' }],
      skippedHintRows: 0,
    };
  }

  const now = new Date().toISOString().replace('T', ' ').slice(0, 19);
  const rules: RuleRecord[] = [];
  const errors: Array<{ rowNumber: number; message: string }> = [];
  let skippedHintRows = 0;
  let seq = 0;

  for (let i = 1; i < rows.length; i += 1) {
    const rowNumber = i + 1;
    const row = rows[i];
    if (!row || row.every((c) => String(c ?? '').trim() === '')) {
      continue;
    }

    const ruleName = String(row[0] ?? '').trim();
    const productType = String(row[1] ?? '').trim();
    const ruleType = String(row[2] ?? '核保规则').trim() || '核保规则';
    const rawPriority = String(row[3] ?? '').trim();
    const conditionExpr = String(row[4] ?? '').trim();
    const conclusion = String(row[5] ?? '').trim();
    const rawExtraRate = String(row[6] ?? '').trim().replace(/%$/, '');
    const exclusionParts = String(row[7] ?? '').trim();
    const rawDeferMonths = String(row[8] ?? '').trim();
    const description = String(row[9] ?? '').trim();

    // 自动跳过第 2 行模板填写说明
    if (ruleName.startsWith('必填') || productType.startsWith('必填')) {
      skippedHintRows += 1;
      continue;
    }

    if (!ruleName || !productType || !conditionExpr || !conclusion) {
      errors.push({
        rowNumber,
        message: '缺少必填字段（规则名称* / 适用产品类型* / 命中条件* / 核保结论*）',
      });
      continue;
    }

    try {
      const { andClauses, orClauses } = parseConditionExpr(conditionExpr);
      const priority = rawPriority ? Number(rawPriority) : 10;
      const extraRate = rawExtraRate ? Number(rawExtraRate) : null;
      const deferMonths = rawDeferMonths ? Math.round(Number(rawDeferMonths)) : null;

      if (Number.isNaN(priority)) {
        throw new Error(`优先级不是有效数字：${rawPriority}`);
      }
      if (extraRate !== null && Number.isNaN(extraRate)) {
        throw new Error(`加费比例不是有效数字：${rawExtraRate}`);
      }
      if (deferMonths !== null && Number.isNaN(deferMonths)) {
        throw new Error(`延期月数不是有效数字：${rawDeferMonths}`);
      }

      seq += 1;
      rules.push({
        ruleCode: `${codePrefix}-${String(seq).padStart(3, '0')}`,
        source: 'excel_import',
        sourceExcelRow: rowNumber,
        ruleName,
        productType,
        ruleType,
        priority,
        conditionExpr,
        andClauses,
        orClauses,
        conclusion,
        extraRate,
        exclusionParts,
        deferMonths,
        description: description || ruleName,
        enabled: true,
        updatedAt: now,
      });
    } catch (err) {
      errors.push({
        rowNumber,
        message: err instanceof Error ? err.message : String(err),
      });
    }
  }

  return { rules, errors, skippedHintRows };
}
