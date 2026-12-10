import { describe, expect, it } from 'vitest';
import { evaluateUnderwriting } from '../engine';
import {
  exportRulesToExcelBytes,
  parseRulesFromExcelBuffer,
  reconcileImportedRules,
} from '../excelCodec';
import { buildOfficialExamFacts } from '../examReport';
import { getSeedRules } from '../seedData';
import type { CustomerFacts, RuleRecord } from '../types';

const SEED = getSeedRules();

/** 模拟「导出 Excel → 在表格中修改 → 导入」 */
function importFromExcel(existing: RuleRecord[], edited: RuleRecord[]) {
  return reconcileImportedRules(
    existing,
    parseRulesFromExcelBuffer(exportRulesToExcelBytes(edited), 'UW-XLS').rules
  );
}

/** 与数据库增量合并一致：同编号覆盖，新编号追加 */
function mergeIntoLibrary(existing: RuleRecord[], incoming: RuleRecord[]): RuleRecord[] {
  const map = new Map(existing.map((r) => [r.ruleCode, r]));
  for (const r of incoming) map.set(r.ruleCode, r);
  return Array.from(map.values());
}

function makeRule(overrides: Partial<RuleRecord>): RuleRecord {
  return { ...SEED.find((r) => r.ruleCode === 'UW-CC-007')!, ...overrides };
}

function diseaseRule(name: string): RuleRecord {
  return makeRule({
    ruleName: `${name}测试规则`,
    conditionExpr: `疾病患有${name}`,
    andClauses: [{ field: '疾病', operator: '患有', value: name, value_type: 'disease_list' }],
  });
}

describe('Excel 导入：与现有规则对应，不重复写入', () => {
  it('全量导出后原样增量导回，规则数与加费比例均不变', () => {
    const result = importFromExcel(SEED, SEED);
    expect(result).toMatchObject({ updated: 677, added: 0, collapsed: 0 });

    const library = mergeIntoLibrary(SEED, result.rules);
    expect(library).toHaveLength(677);
    const decision = evaluateUnderwriting({
      productType: '健康险',
      facts: {
        ...buildOfficialExamFacts(),
        age: 35,
        occupationClass: 2,
        smoking: '否',
        drinking: '否',
        treeAnswers: {},
      } as CustomerFacts,
      rules: library,
    });
    expect(decision.extraRateTotal).toBe(15);
    expect(decision.matchedRules).toHaveLength(2);
  });

  it('修改比例、结论或条件后导入，均更新原规则而不是新增', () => {
    const cases: Array<Partial<RuleRecord>> = [
      { extraRate: 25 },
      { conclusion: '拒保', extraRate: null },
      {
        conditionExpr: 'BMI大于等于28 且 BMI小于等于32',
        andClauses: [
          { field: 'BMI', operator: '大于等于', value: 28, value_type: 'number' },
          { field: 'BMI', operator: '小于等于', value: 32, value_type: 'number' },
        ],
      },
    ];
    for (const change of cases) {
      const result = importFromExcel(SEED, [makeRule(change)]);
      expect(result).toMatchObject({ updated: 1, added: 0 });
      expect(result.rules[0].ruleCode).toBe('UW-CC-007');
      expect(result.rules[0].conclusion).toBe(change.conclusion ?? '加费承保');
    }
    expect(importFromExcel(SEED, [makeRule({ extraRate: 25 })]).rules[0].extraRate).toBe(25);
  });

  it('已停用的规则导入后保持停用', () => {
    const library = SEED.map((r) => (r.ruleCode === 'UW-CC-007' ? { ...r, enabled: false } : r));
    const result = importFromExcel(library, library);
    expect(result.rules.find((r) => r.ruleCode === 'UW-CC-007')?.enabled).toBe(false);
  });

  it('先后导入两份不同文件，新规则编号递增而不互相覆盖', () => {
    const first = importFromExcel(SEED, [diseaseRule('测试病甲')]);
    expect(first).toMatchObject({ updated: 0, added: 1 });
    const library = mergeIntoLibrary(SEED, first.rules);

    const second = importFromExcel(library, [diseaseRule('测试病乙')]);
    expect(second.added).toBe(1);
    expect(second.rules[0].ruleCode).not.toBe(first.rules[0].ruleCode);
    expect(mergeIntoLibrary(library, second.rules)).toHaveLength(679);
  });

  it('条件相同但结论不同的两条规则各自保留，完全重复的行只留后一行', () => {
    const extra = makeRule({ extraRate: 15 });
    const exclusion = makeRule({
      ruleCode: 'UW-CC-900',
      ruleName: 'BMI偏高除外规则',
      conclusion: '除外责任',
      extraRate: null,
      exclusionParts: '代谢疾病',
    });
    const library = [...SEED, exclusion];
    const result = importFromExcel(library, [exclusion, extra, makeRule({ extraRate: 30 })]);
    expect(result).toMatchObject({ updated: 2, added: 0, collapsed: 1 });
    const byCode = new Map(result.rules.map((r) => [r.ruleCode, r]));
    expect(byCode.get('UW-CC-900')?.conclusion).toBe('除外责任');
    expect(byCode.get('UW-CC-007')?.extraRate).toBe(30);
  });
});
