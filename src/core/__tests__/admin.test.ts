import { describe, expect, it } from 'vitest';
import {
  computeAdminOverviewStats,
  filterCases,
  filterRules,
  generateNextRuleCode,
} from '../adminHelpers';
import { evaluateUnderwriting } from '../engine';
import { exportRulesToJsonPack, parseRulesFromJsonText } from '../jsonRuleCodec';
import { buildUnderwritingCaseRecord } from '../reportContract';
import { getSeedRules, SEED_PRODUCTS } from '../seedData';

const SEED_RULES = getSeedRules();

describe('Milestone 3 · JSON 规则包热替换编解码与校验', () => {
  it('可无损导出并重新解析全量 677 条规则 JSON 包', () => {
    const jsonText = exportRulesToJsonPack(SEED_RULES);
    const parsed = parseRulesFromJsonText(jsonText);
    expect(parsed.errors).toHaveLength(0);
    expect(parsed.rules).toHaveLength(677);
    expect(parsed.rules[0].ruleCode).toBe(SEED_RULES[0].ruleCode);
  });

  it('拦截畸形 JSON 或未知 DSL 字段并给出清晰定位', () => {
    const badJson = parseRulesFromJsonText('{invalid json');
    expect(badJson.errors.length).toBeGreaterThan(0);

    const badRule = parseRulesFromJsonText(
      JSON.stringify([
        {
          ruleCode: 'UW-BAD-001',
          ruleName: '测试错误字段',
          productType: '健康险',
          conditionExpr: '未知指标大于等于100',
          conclusion: '拒保',
        },
      ])
    );
    expect(badRule.rules).toHaveLength(0);
    expect(badRule.errors[0].message).toContain('未知条件字段');
  });
});

describe('Milestone 3 · 后台检索、编号生成与概览统计', () => {
  it('递增生成不冲突的 UW-CC 规则编号', () => {
    const nextCode = generateNextRuleCode(SEED_RULES);
    expect(nextCode).toBe('UW-CC-669');
  });

  it('支持多维条件组合筛选规则与案件台账', () => {
    const filtered = filterRules(SEED_RULES, {
      query: '高血压',
      productType: '健康险',
      ruleType: '核保规则',
      conclusion: '加费承保',
      status: 'enabled',
    });
    expect(filtered.length).toBeGreaterThanOrEqual(1);
    expect(filtered.every((r) => r.productType === '健康险' && r.conclusion === '加费承保')).toBe(true);

    const product = SEED_PRODUCTS[1]; // HEALTH-001
    const facts = {
      customerName: '李某某',
      customerPhone: '13812340001',
      age: 35,
      gender: '男',
      occupationClass: 2,
      bmi: 29.0,
      smoking: '否' as const,
      drinking: '否' as const,
      diseases: ['脂肪肝'],
      diseaseSeverity: '轻度',
      rawAnomalies: ['胰腺回声增强'],
      treeAnswers: {},
    };
    const dec = evaluateUnderwriting({
      productType: product.productType,
      facts,
      rules: SEED_RULES,
    });
    const rec = buildUnderwritingCaseRecord({
      caseNo: 'UW-TEST-100',
      sessionId: 'SES-100',
      taskId: 'TASK-100',
      product,
      facts,
      decision: dec,
    });

    const hitCases = filterCases([rec], {
      query: '李某某',
      conclusion: '全部',
      reviewStatus: '待复核',
      transferOnly: 'yes',
    });
    expect(hitCases).toHaveLength(1);

    const stats = computeAdminOverviewStats(SEED_RULES, SEED_PRODUCTS, [rec]);
    expect(stats.totalRules).toBe(677);
    expect(stats.pendingReviewCases).toBe(1);
    expect(stats.transferHumanCases).toBe(1);
  });
});
