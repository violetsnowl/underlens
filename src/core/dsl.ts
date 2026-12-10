import { FIELD_SCHEMA } from './seedData';
import type { DslClause, DslOperator, FieldSchemaItem } from './types';

const FIELD_MAP = new Map<string, FieldSchemaItem>(
  FIELD_SCHEMA.map((item) => [item.name, item])
);

const CLAUSE_REGEX = /^([^\s]+?)(大于等于|小于等于|患有|等于)(.+)$/;

export interface ParsedConditionGroups {
  andClauses: DslClause[];
  orClauses: DslClause[];
}

export function getFieldSchema(fieldName: string): FieldSchemaItem | undefined {
  return FIELD_MAP.get(fieldName);
}

/**
 * 解析单条子句，例如 "收缩压大于等于160" -> { field: '收缩压', operator: '大于等于', value: 160 }
 */
export function parseSingleClause(rawClause: string): DslClause {
  const trimmed = rawClause.trim();
  const match = CLAUSE_REGEX.exec(trimmed);
  if (!match) {
    throw new Error(`无法解析条件子句：「${trimmed}」`);
  }
  const field = match[1].trim();
  const operator = match[2] as DslOperator;
  const rawVal = match[3].trim();

  const schema = FIELD_MAP.get(field);
  if (!schema) {
    throw new Error(`未知条件字段：「${field}」（允许的 20 个标准字段请见字段字典）`);
  }

  let value: string | number = rawVal;
  if (schema.type === 'number') {
    const num = Number(rawVal);
    if (Number.isNaN(num)) {
      throw new Error(`字段「${field}」需要数值，但收到「${rawVal}」`);
    }
    value = num;
  }

  return {
    field,
    operator,
    value,
    value_type: schema.type,
  };
}

/**
 * 将自然语言规则表达式解析为 AND + OR 双条件组（兼容 Slide 33 编辑器与 Excel 模板）。
 * 支持：
 *  - 纯 AND：`A 且 B 且 C`
 *  - 纯 OR：`A 或 B`
 *  - 括号复合：`A 且 B 且 (C 或 D)`（用于无代码编辑器同时配置 AND 组和 OR 组后序列化/反序列化）
 */
export function parseConditionExpr(expr: string): ParsedConditionGroups {
  const clean = expr.trim();
  if (!clean) {
    throw new Error('命中条件不能为空');
  }

  // 检查复合括号形态："<AND子句> 且 (<OR子句>)"
  const hybridMatch = /^(.*)\s*且\s*[（(]([^()（）]+)[）)]$/.exec(clean);
  if (hybridMatch) {
    const andPart = hybridMatch[1].trim();
    const orPart = hybridMatch[2].trim();
    const andClauses = andPart
      .split(/\s*且\s*/)
      .filter(Boolean)
      .map(parseSingleClause);
    const orClauses = orPart
      .split(/\s*或\s*/)
      .filter(Boolean)
      .map(parseSingleClause);
    return { andClauses, orClauses };
  }

  const hasAnd = clean.includes('且');
  const hasOr = clean.includes('或');

  if (hasAnd && hasOr) {
    throw new Error(`条件同时包含「且」与「或」且缺少括号分组：「${clean}」`);
  }

  if (hasOr) {
    return {
      andClauses: [],
      orClauses: clean
        .split(/\s*或\s*/)
        .filter(Boolean)
        .map(parseSingleClause),
    };
  }

  return {
    andClauses: clean
      .split(/\s*且\s*/)
      .filter(Boolean)
      .map(parseSingleClause),
    orClauses: [],
  };
}

/**
 * 将单条子句转为紧凑标准 DSL（写入 Excel / condition_expr）
 */
export function formatClauseToDsl(clause: DslClause): string {
  return `${clause.field}${clause.operator}${clause.value}`;
}

/**
 * 将 AND + OR 双条件组序列化为标准 condition_expr
 */
export function formatGroupsToDsl(andClauses: DslClause[], orClauses: DslClause[]): string {
  const andText = andClauses.map(formatClauseToDsl).join(' 且 ');
  const orText = orClauses.map(formatClauseToDsl).join(' 或 ');
  if (andText && orText) {
    return `${andText} 且 (${orText})`;
  }
  return andText || orText;
}

/**
 * 将 AND + OR 条件组渲染为核保师易读的自然语言预览（对齐 Slide 33 右栏「条件自测」）
 */
export function formatClauseHuman(clause: DslClause): string {
  const schema = FIELD_MAP.get(clause.field);
  const unit = schema?.unit && !schema.unit.includes('(') ? schema.unit : '';
  const opText: Record<DslOperator, string> = {
    大于等于: '不低于',
    小于等于: '不高于',
    患有: '为',
    等于: '为',
  };
  return `${clause.field} ${opText[clause.operator]} ${clause.value}${unit}`;
}

export function formatRuleHumanSummary(andClauses: DslClause[], orClauses: DslClause[]): string {
  const andParts = andClauses.map(formatClauseHuman);
  const orParts = orClauses.map(formatClauseHuman);

  if (andParts.length === 0 && orParts.length === 0) {
    return '尚未配置任何触发条件';
  }
  if (andParts.length > 0 && orParts.length > 0) {
    return `当同时满足（${andParts.join('，且 ')}），并且满足任一（${orParts.join('，或 ')}）时命中本规则`;
  }
  if (andParts.length > 0) {
    return `当 ${andParts.join('，且 ')} 时命中本规则`;
  }
  return `当 ${orParts.join('，或 ')} 时命中本规则`;
}

/**
 * 提取某条规则所引用的去重字段名列表（供 Slide 33 右栏「本规则引用 N 个索引字段」展示）
 */
export function extractReferencedFields(andClauses: DslClause[], orClauses: DslClause[]): string[] {
  const set = new Set<string>();
  for (const cl of [...andClauses, ...orClauses]) {
    if (cl.field) set.add(cl.field);
  }
  return Array.from(set);
}
