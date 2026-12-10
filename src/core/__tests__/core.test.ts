import { describe, expect, it } from 'vitest';
import {
  formatGroupsToDsl,
  formatRuleHumanSummary,
  parseConditionExpr,
} from '../dsl';
import { evaluateSingleRule, evaluateUnderwriting } from '../engine';
import { exportRulesToExcelBytes, parseRulesFromExcelBuffer } from '../excelCodec';
import {
  calculateBmi,
  calculateHypertensionGrade,
  maskPhoneNumber,
  normalizeCustomerFacts,
  normalizeDiseaseName,
} from '../normalizer';
import { buildUnderwritingCaseRecord } from '../reportContract';
import {
  getSeedRules,
  OFFICIAL_EXAM_REPORT_TRUTH,
  SEED_DISEASE_TREES,
  SEED_PRODUCTS,
} from '../seedData';
import {
  buildOpeningGreeting,
  computeNextDialogAction,
  createInitialDialogState,
  createInitialFacts,
  extractFactsFromUserText,
  mergeCustomerFacts,
} from '../stateMachine';
import { MANDATORY_DISCLAIMER, type RuleRecord } from '../types';

const ALL_RULES = getSeedRules();

describe('UnderLens DSL 解析与格式化（677 条全量验证）', () => {
  it('677 条清洗后的规则全部可双向解析且无异常', () => {
    expect(ALL_RULES.length).toBe(677);
    for (const rule of ALL_RULES) {
      const parsed = parseConditionExpr(rule.conditionExpr);
      expect(parsed.andClauses.length + parsed.orClauses.length).toBeGreaterThan(0);
      const rebuilt = formatGroupsToDsl(parsed.andClauses, parsed.orClauses);
      expect(rebuilt.length).toBeGreaterThan(0);
    }
  });

  it('支持 Slide 33 的 AND + OR 双组复合条件求值与自然语言预览', () => {
    const parsed = parseConditionExpr('疾病患有高血压 且 (收缩压大于等于160 或 舒张压大于等于100)');
    expect(parsed.andClauses).toHaveLength(1);
    expect(parsed.orClauses).toHaveLength(2);
    expect(formatRuleHumanSummary(parsed.andClauses, parsed.orClauses)).toContain('当同时满足');

    const hit = evaluateSingleRule(parsed, {
      diseases: ['高血压'],
      rawAnomalies: [],
      treeAnswers: {},
      systolicBp: 145,
      diastolicBp: 102,
    });
    expect(hit.matched).toBe(true);
    expect(hit.hitFacts).toContain('舒张压=102');

    const miss = evaluateSingleRule(parsed, {
      diseases: ['高血压'],
      rawAnomalies: [],
      treeAnswers: {},
      systolicBp: 145,
      diastolicBp: 92,
    });
    expect(miss.matched).toBe(false);
  });
});

describe('数据归一化与脏数据排雷回归保护', () => {
  it('自动计算 BMI、高血压分级、手机号脱敏与疾病同义词', () => {
    expect(calculateBmi(180.5, 94.5)).toBe(29.0);
    expect(calculateHypertensionGrade(133, 81)).toBeUndefined();
    expect(calculateHypertensionGrade(148, 92)).toBe(1);
    expect(calculateHypertensionGrade(165, 95)).toBe(2);
    expect(calculateHypertensionGrade(182, 112)).toBe(3);
    expect(maskPhoneNumber('13812340001')).toBe('138****0001');
    expect(normalizeDiseaseName('disease_高尿酸血症')).toBe('高尿酸血症');
    expect(normalizeDiseaseName('腿部曲张静脉')).toBe('下肢静脉曲张');
    expect(normalizeDiseaseName('脑中风')).toBe('缺血性脑卒中');
  });

  it('回归 R25 逻辑反转修复：30 岁买意外险标体通过，66 岁买意外险被拒保', () => {
    const ok30 = evaluateUnderwriting({
      productType: '意外险',
      facts: {
        age: 30,
        gender: '男',
        occupationClass: 1,
        bmi: 22.1,
        smoking: '否',
        drinking: '否',
        diseases: [],
        rawAnomalies: [],
        treeAnswers: {},
      },
      rules: ALL_RULES,
    });
    expect(ok30.finalConclusion).toBe('标准体承保');
    expect(ok30.matchedRules).toHaveLength(0);

    const rej66 = evaluateUnderwriting({
      productType: '意外险',
      facts: {
        age: 66,
        gender: '男',
        occupationClass: 1,
        bmi: 22.1,
        smoking: '否',
        drinking: '否',
        diseases: [],
        rawAnomalies: [],
        treeAnswers: {},
      },
      rules: ALL_RULES,
    });
    expect(rej66.finalConclusion).toBe('拒保');
    expect(rej66.matchedRules[0].ruleName).toContain('意外险年龄超限');
  });

  it('回归消歧修复：下肢静脉曲张命中除外责任，不被食道静脉曲张 P5 拒保误杀', () => {
    const res = evaluateUnderwriting({
      productType: '健康险',
      facts: {
        age: 35,
        gender: '女',
        occupationClass: 1,
        bmi: 21.5,
        smoking: '否',
        drinking: '否',
        diseases: ['腿部曲张静脉'],
        rawAnomalies: [],
        treeAnswers: {},
      },
      rules: ALL_RULES,
    });
    expect(res.finalConclusion).toBe('除外责任');
    expect(res.matchedRules[0].ruleName).toContain('腿部曲张静脉');
  });

  it('回归 R676-678 隔离：生活习惯填写抽烟/饮酒不会误触发疾病拒保', () => {
    const res = evaluateUnderwriting({
      productType: '健康险',
      facts: {
        age: 32,
        gender: '男',
        occupationClass: 1,
        bmi: 23.0,
        smoking: '是',
        drinking: '是',
        diseases: [],
        rawAnomalies: [],
        treeAnswers: {},
      },
      rules: ALL_RULES,
    });
    expect(res.finalConclusion).toBe('标准体承保');
  });

  it('回归性别识别：年龄后直接写性别也能识别', () => {
    const genderOf = (text: string) => extractFactsFromUserText(text, createInitialFacts()).gender;
    expect(genderOf('35岁男，2类职业，轻度脂肪肝，不抽烟不喝酒')).toBe('男');
    expect(genderOf('28周岁女性，1类职业')).toBe('女');
    expect(genderOf('40岁的男士')).toBe('男');
    expect(genderOf('35岁，女，1类职业')).toBe('女');
    expect(genderOf('35岁，2类职业')).toBeUndefined();
  });

  it('回归血压单位误读：mmHg / 毫米汞柱不会被当成结节最大径', () => {
    const diameterOf = (text: string) =>
      extractFactsFromUserText(text, createInitialFacts()).noduleMaxDiameterMm;
    expect(diameterOf('甲状腺结节，血压120/80mmHg')).toBeUndefined();
    expect(diameterOf('甲状腺结节，血压120/80 mm Hg')).toBeUndefined();
    expect(diameterOf('甲状腺结节，血压120/80毫米汞柱')).toBeUndefined();
    expect(diameterOf('血压120/80mmHg，甲状腺结节最大径1.2cm')).toBe(12);
    expect(diameterOf('甲状腺结节最大径6毫米')).toBe(6);

    // 先说血压再说结节时，仍须命中「TI-RADS 3 级且最大径 ≤10mm」的除外责任规则
    const facts = mergeCustomerFacts(
      createInitialFacts(),
      extractFactsFromUserText('血压120/80mmHg，甲状腺结节3级，最大径6mm', createInitialFacts())
    );
    expect(facts.noduleMaxDiameterMm).toBe(6);
    const res = evaluateUnderwriting({ productType: '健康险', facts, rules: ALL_RULES });
    expect(res.matchedRules.map((r) => r.ruleCode)).toContain('UW-CC-003');
  });

  it('回归分级串位：高血压分级与结节 TI-RADS 分级各归各位', () => {
    const gradesOf = (text: string, diseases: string[] = []) => {
      const patch = extractFactsFromUserText(text, { ...createInitialFacts(), diseases });
      return { nodule: patch.tiRadsGrade, hypertension: patch.diseaseGrade };
    };

    // 两种病同时出现，顺序与写法不同
    const both = { nodule: 3, hypertension: 2 };
    expect(gradesOf('高血压2级，甲状腺结节TI-RADS 3级')).toEqual(both);
    expect(gradesOf('甲状腺结节TI-RADS 3级，高血压2级')).toEqual(both);
    expect(gradesOf('甲状腺结节3级高血压2级')).toEqual(both);
    expect(gradesOf('2级高血压和3级的甲状腺结节')).toEqual(both);
    expect(gradesOf('高血压 2级 甲状腺结节 3级')).toEqual(both);
    expect(gradesOf('甲状腺结节和2级高血压')).toEqual({ nodule: undefined, hypertension: 2 });
    expect(gradesOf('甲状腺结节和 2 级 高血压')).toEqual({ nodule: undefined, hypertension: 2 });
    expect(gradesOf('高血压，甲状腺结节TI-RADS分级为3级')).toEqual({ nodule: 3, hypertension: undefined });

    // 只提到一种病，或在追问中只回答分级
    expect(gradesOf('有高血压，医生说是1级')).toEqual({ nodule: undefined, hypertension: 1 });
    expect(gradesOf('3级', ['甲状腺结节'])).toEqual({ nodule: 3, hypertension: undefined });
    expect(gradesOf('2级', ['高血压'])).toEqual({ nodule: undefined, hypertension: 2 });
    expect(gradesOf('3级')).toEqual({ nodule: undefined, hypertension: undefined });

    // 先说高血压分级时，TI-RADS 4 级仍须命中拒保规则
    const facts = mergeCustomerFacts(
      createInitialFacts(),
      extractFactsFromUserText('高血压2级，甲状腺结节TI-RADS 4级', createInitialFacts())
    );
    const res = evaluateUnderwriting({ productType: '健康险', facts, rules: ALL_RULES });
    expect(res.matchedRules.map((r) => r.ruleCode)).toContain('UW-CC-004');
    expect(res.finalConclusion).toBe('拒保');
  });
});

describe('4 条黄金实机验收剧本端到端验证', () => {
  it('剧本 A：30 岁 1 类职业健康客户投保《定期寿险家庭版》极速标准体承保', () => {
    const product = SEED_PRODUCTS.find((p) => p.code === 'LIFE-004')!;
    expect(buildOpeningGreeting(product.name)).toContain('定期寿险家庭版');

    let facts = createInitialFacts();
    let state = createInitialDialogState();

    const p1 = extractFactsFromUserText('30岁，男性，程序员，身体健康没有既往病史', facts);
    facts = mergeCustomerFacts(facts, p1);
    const step1 = computeNextDialogAction({
      productType: product.productType,
      facts,
      state,
      turnCount: 1,
      rules: ALL_RULES,
    });
    expect(step1.showConfirmCard).toBe(false);
    expect(step1.missingSlots).toContain('身高与体重');

    const p2 = extractFactsFromUserText('身高175cm，体重68kg，不吸烟不饮酒', facts);
    facts = mergeCustomerFacts(facts, p2);
    state = step1.nextState;
    const step2 = computeNextDialogAction({
      productType: product.productType,
      facts,
      state,
      turnCount: 2,
      rules: ALL_RULES,
    });
    expect(step2.showConfirmCard).toBe(true);

    const decision = evaluateUnderwriting({
      productType: product.productType,
      facts,
      rules: ALL_RULES,
    });
    expect(decision.finalConclusion).toBe('标准体承保');
    expect(decision.transferToHuman).toBe(false);
    expect(decision.disclaimer).toBe(MANDATORY_DISCLAIMER);
  });

  it('剧本 B：官方《体检报告.pdf》多模态真值 + 安心健康保 2024 复合命中与未收录异常转人工提示', () => {
    const product = SEED_PRODUCTS.find((p) => p.code === 'HEALTH-001')!;
    const facts = normalizeCustomerFacts({
      customerName: OFFICIAL_EXAM_REPORT_TRUTH.customerName,
      customerPhone: '13812340001',
      age: 35,
      gender: OFFICIAL_EXAM_REPORT_TRUTH.gender,
      occupationName: '保险销售',
      occupationClass: 2,
      heightCm: OFFICIAL_EXAM_REPORT_TRUTH.heightCm,
      weightKg: OFFICIAL_EXAM_REPORT_TRUTH.weightKg,
      bmi: OFFICIAL_EXAM_REPORT_TRUTH.bmi,
      systolicBp: OFFICIAL_EXAM_REPORT_TRUTH.systolicBp,
      diastolicBp: OFFICIAL_EXAM_REPORT_TRUTH.diastolicBp,
      smoking: '否',
      drinking: '否',
      diseases: [...OFFICIAL_EXAM_REPORT_TRUTH.diseases],
      diseaseSeverity: OFFICIAL_EXAM_REPORT_TRUTH.diseaseSeverity,
      rawAnomalies: [...OFFICIAL_EXAM_REPORT_TRUTH.rawAnomalies],
      treeAnswers: {},
    });

    const decision = evaluateUnderwriting({
      productType: product.productType,
      facts,
      rules: ALL_RULES,
    });

    expect(decision.matchedRules.some((r) => r.ruleName.includes('BMI偏高') && r.extraRate === 15)).toBe(true);
    expect(decision.matchedRules.some((r) => r.ruleName.includes('脂肪肝轻度') && r.conclusion === '除外责任')).toBe(true);
    expect(decision.extraRateTotal).toBe(15);
    expect(decision.exclusionPartsText).toContain('脂肪肝');
    expect(decision.unmatchedAnomalies).toContain('胰腺回声增强');
    expect(decision.unmatchedAnomalies).toContain('QRS时限增宽');
    expect(decision.transferToHuman).toBe(true);
    expect(decision.popCards.length).toBeGreaterThanOrEqual(3);

    const caseRec = buildUnderwritingCaseRecord({
      caseNo: 'UW-20261210-001',
      sessionId: 'SES-001',
      taskId: 'TASK-001',
      product,
      facts,
      decision,
    });
    expect(caseRec.customerPhoneMasked).toBe('138****0001');
    expect(caseRec.extraRateInfo).toBe('加费比例: 15%');
    expect(caseRec.disclaimer).toBe(MANDATORY_DISCLAIMER);
  });

  it('剧本 C：13 种疾病精细追问树（肾囊肿、肠息肉及支气管扩张“按照现症处理”跳转）', () => {
    // 1) 肾囊肿：简单囊肿 + 每侧<=2个且<5cm -> 寿险/重疾/健康险标体，覆盖 683 条底盘里的粗粒度拒保规则！
    const renalSimple = evaluateUnderwriting({
      productType: '健康险',
      facts: {
        age: 34,
        gender: '女',
        occupationClass: 1,
        bmi: 21,
        smoking: '否',
        drinking: '否',
        diseases: ['肾囊肿'],
        rawAnomalies: [],
        treeAnswers: {
          肾囊肿: ['简单囊肿', '是'],
        },
      },
      rules: ALL_RULES,
      diseaseTrees: SEED_DISEASE_TREES,
    });
    expect(renalSimple.finalConclusion).toBe('标准体承保');
    expect(renalSimple.matchedRules[0].ruleSource).toBe('disease_tree');
    expect(renalSimple.popCards[0].authoritySource).toContain('中华医学会');

    // 2) 肠息肉：状态机逐级追问 + 良性单发已切除无复发 -> 标体
    let facts = mergeCustomerFacts(createInitialFacts(), {
      age: 36,
      gender: '男',
      occupationClass: 1,
      bmi: 22.5,
      smoking: '否',
      drinking: '否',
      diseases: ['肠息肉'],
    });
    const q1 = computeNextDialogAction({
      productType: '重疾险',
      facts,
      state: createInitialDialogState(),
      turnCount: 1,
      rules: ALL_RULES,
    });
    expect(q1.activeDiseaseTree).toBe('肠息肉');
    expect(q1.quickOptions).toEqual(['是', '否']);

    // 3) 支气管扩张：否 -> 否（触发按照现症处理跳转） -> 轻微症状 => 重疾险加费承保
    const bronchRedirect = evaluateUnderwriting({
      productType: '重疾险',
      facts: {
        age: 38,
        gender: '男',
        occupationClass: 1,
        bmi: 22,
        smoking: '否',
        drinking: '否',
        diseases: ['支气管扩张'],
        rawAnomalies: [],
        treeAnswers: {
          支气管扩张: ['否', '否', '轻微的症状（病变局限于一个肺叶，FEV1正常或仅轻微受损）'],
        },
      },
      rules: ALL_RULES,
    });
    expect(bronchRedirect.finalConclusion).toBe('加费承保');
    expect(bronchRedirect.matchedRules[0].hitFacts.some((s) => s.includes('转入现症评估'))).toBe(true);
  });

  it('剧本 D：规则热替换 + Excel 10 列模板无损导出与重新导入', () => {
    const sampleRules: RuleRecord[] = ALL_RULES.slice(0, 20);
    const bytes = exportRulesToExcelBytes(sampleRules);
    const imported = parseRulesFromExcelBuffer(bytes, 'UW-TEST');
    expect(imported.errors).toHaveLength(0);
    expect(imported.skippedHintRows).toBe(1);
    expect(imported.rules).toHaveLength(20);

    // 模拟后台无代码将 BMI 偏高加费比例从 15% 修改为 25% -> 引擎立即按新规则生效
    const modified = ALL_RULES.map((r) =>
      r.ruleName.includes('BMI偏高') ? { ...r, extraRate: 25 } : r
    );
    const afterChange = evaluateUnderwriting({
      productType: '健康险',
      facts: {
        age: 30,
        gender: '男',
        occupationClass: 1,
        bmi: 29.0,
        smoking: '否',
        drinking: '否',
        diseases: [],
        rawAnomalies: [],
        treeAnswers: {},
      },
      rules: modified,
    });
    expect(afterChange.finalConclusion).toBe('加费承保');
    expect(afterChange.extraRateTotal).toBe(25);
  });
});
