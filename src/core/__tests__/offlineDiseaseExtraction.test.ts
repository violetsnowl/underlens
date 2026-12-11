import { describe, expect, it } from 'vitest';
import { extractSlotsWithProvider } from '@/services/aiClient';
import { parseConditionExpr } from '../dsl';
import { evaluateUnderwriting } from '../engine';
import { exportRulesToExcelBytes, parseRulesFromExcelBuffer } from '../excelCodec';
import { normalizeDiseaseName } from '../normalizer';
import { getSeedRules } from '../seedData';
import {
  computeNextDialogAction,
  createInitialDialogState,
  createInitialFacts,
  mergeCustomerFacts,
} from '../stateMachine';
import type { CustomerFacts, RuleRecord } from '../types';

const ALL_RULES = getSeedRules();
const PRODUCT_TYPES = ['寿险', '重疾险', '健康险', '意外险'];
const HEALTHY_BASE = '40岁男，2类职业，身高172cm，体重66kg，不抽烟不喝酒';

/** 规则库里「疾病 患有 X」的全部病名；吸烟、饮酒是规则表遗留的误填，不算疾病 */
const RULE_DISEASES = Array.from(
  new Set(
    ALL_RULES.flatMap((r) => [...r.andClauses, ...r.orClauses])
      .filter((c) => c.field === '疾病')
      .map((c) => String(c.value))
  )
).filter((name) => name !== '吸烟' && name !== '饮酒');

/** 与客户端未配置模型 Key 时走同一入口 */
async function extractOffline(
  userText: string,
  rules: RuleRecord[] = ALL_RULES,
  currentFacts: CustomerFacts = createInitialFacts()
): Promise<CustomerFacts> {
  const result = await extractSlotsWithProvider({
    profile: null,
    offlineFallbackEnabled: true,
    userText,
    currentFacts,
    productName: '定期寿险家庭版',
    rules,
  });
  expect(result.usedRemoteAi).toBe(false);
  return mergeCustomerFacts(currentFacts, result.factsPatch);
}

async function diseasesOf(userText: string, rules?: RuleRecord[]): Promise<string[]> {
  return (await extractOffline(userText, rules)).diseases;
}

function buildRule(conditionExpr: string, patch: Partial<RuleRecord> = {}): RuleRecord {
  return {
    ...ALL_RULES[0],
    ...patch,
    ruleCode: patch.ruleCode ?? 'UW-TEST-001',
    conditionExpr,
    ...parseConditionExpr(conditionExpr),
  };
}

describe('离线模式按实时规则库识别疾病', () => {
  it('规则库每种疾病以「我有X」说出，都只识别为对应的标准名', async () => {
    expect(RULE_DISEASES).toHaveLength(268);
    const wrong: string[] = [];
    for (const name of RULE_DISEASES) {
      const actual = await diseasesOf(`我有${name}`);
      if (actual.join('|') !== normalizeDiseaseName(name)) {
        wrong.push(`${name} -> [${actual.join('、')}]`);
      }
    }
    expect(wrong).toEqual([]);
  });

  it('用对话说出疾病与直接登记该疾病，各险种结论一致', async () => {
    const base = await extractOffline(HEALTHY_BASE);
    expect(base.diseases).toEqual([]);
    const wrong: string[] = [];
    for (const name of RULE_DISEASES) {
      const spoken = await extractOffline(`${HEALTHY_BASE}，${name}`);
      const registered = mergeCustomerFacts(base, { diseases: [name], hasMedicalHistory: true });
      for (const productType of PRODUCT_TYPES) {
        const actual = evaluateUnderwriting({ productType, facts: spoken, rules: ALL_RULES });
        const expected = evaluateUnderwriting({ productType, facts: registered, rules: ALL_RULES });
        if (actual.finalConclusion !== expected.finalConclusion) {
          wrong.push(`${productType} ${name}：${actual.finalConclusion}，应为${expected.finalConclusion}`);
        }
      }
    }
    expect(wrong).toEqual([]);
  });

  it('回归气胸漏识别：寿险客户说出气胸须延期承保', async () => {
    const facts = await extractOffline(`${HEALTHY_BASE}，气胸`);
    expect(facts.diseases).toEqual(['气胸']);

    const action = computeNextDialogAction({
      productType: '寿险',
      facts,
      state: createInitialDialogState(),
      turnCount: 1,
      rules: ALL_RULES,
    });
    expect(action.showConfirmCard).toBe(true);

    const decision = evaluateUnderwriting({ productType: '寿险', facts, rules: ALL_RULES });
    expect(decision.finalConclusion).toBe('延期承保');
    expect(decision.matchedRules.map((r) => r.ruleCode)).toContain('UW-CC-036');
  });

  it('后台新建与 Excel 导入的规则病名立即可识别，停用的规则不提供病名', async () => {
    const created = buildRule('疾病患有肺泡蛋白沉积症 且 (年龄大于等于18 或 疾病患有朗格汉斯细胞增生症)');
    expect(await diseasesOf('我有肺泡蛋白沉积症')).toEqual([]);
    expect(await diseasesOf('我有肺泡蛋白沉积症', [...ALL_RULES, created])).toEqual(['肺泡蛋白沉积症']);
    expect(await diseasesOf('我有朗格汉斯细胞增生症', [created])).toEqual(['朗格汉斯细胞增生症']);

    const imported = parseRulesFromExcelBuffer(exportRulesToExcelBytes([created]), 'UW-TEST');
    expect(imported.errors).toHaveLength(0);
    expect(await diseasesOf('我有肺泡蛋白沉积症', imported.rules)).toEqual(['肺泡蛋白沉积症']);

    expect(await diseasesOf('我有肺泡蛋白沉积症', [{ ...created, enabled: false }])).toEqual([]);
  });

  it('西文大小写与中英文之间的空格不影响识别', async () => {
    expect(await diseasesOf('我有iga肾病')).toEqual(['IgA肾病']);
    expect(await diseasesOf('我有 IgA 肾病')).toEqual(['IgA肾病']);
    expect(await diseasesOf('心电图提示 st 段改变')).toEqual(['ST段改变']);
    expect(await diseasesOf('确诊 1 型糖尿病')).toEqual(['1型糖尿病']);
  });
});

describe('离线模式的误命中防护', () => {
  it('具体病名不会连带命中名称里包含的其他疾病', async () => {
    expect(await diseasesOf('不完全左束支传导阻滞')).toEqual(['不完全左束支传导阻滞']);
    expect(await diseasesOf('不完全性左束支传导阻滞')).toEqual(['不完全左束支传导阻滞']);
    expect(await diseasesOf('新生儿黄疸')).toEqual(['新生儿黄疸']);
    expect(await diseasesOf('不稳定型心绞痛')).toEqual(['不稳定型心绞痛']);
    expect(await diseasesOf('妊娠糖尿病')).toEqual(['妊娠期糖尿病']);
    expect(await diseasesOf('非酒精性脂肪肝')).toEqual(['脂肪肝']);
    // 分别说出时仍须各自记录
    expect(await diseasesOf('有糖尿病，怀孕时查出妊娠期糖尿病')).toEqual(
      expect.arrayContaining(['糖尿病', '妊娠期糖尿病'])
    );
  });

  it('规则库每种疾病的否定说法都不记录', async () => {
    const wrong: string[] = [];
    for (const name of RULE_DISEASES) {
      for (const text of [`没有${name}`, `无${name}`, `从来没得过${name}`, `否认${name}病史`]) {
        const actual = await diseasesOf(text);
        if (actual.length > 0) wrong.push(`${text} -> [${actual.join('、')}]`);
      }
    }
    expect(wrong).toEqual([]);
  });

  it('并列否定与后置否定不记录', async () => {
    for (const text of [
      '没有气胸',
      '无丙肝',
      '没有高血压、糖尿病、气胸',
      '无高血压糖尿病史',
      '否认高血压、糖尿病及冠心病史',
      '没有高血压和气胸，也没有丙肝',
      '无吸烟、饮酒、高血压史',
      '胸片未见明显气胸',
      '不是气胸',
      '没有明显的气胸',
      '气胸没有，丙肝也没有',
      '高血压、糖尿病都没有',
      '高血压：无 糖尿病：无',
      '没怀孕',
    ]) {
      expect(await diseasesOf(text), text).toEqual([]);
    }
  });

  it('否定只作用于被否定的疾病，含义不明时保留记录', async () => {
    const cases: Array<[string, string[]]> = [
      ['没有高血压，有气胸', ['气胸']],
      ['没有高血压但有气胸', ['气胸']],
      ['没有高血压，气胸三年了', ['气胸']],
      ['不抽烟不喝酒、气胸', ['气胸']],
      ['饮酒：无 气胸：有', ['气胸']],
      ['气胸没有复发', ['气胸']],
      ['没有气胸复发', ['气胸']],
      ['已经没有气胸了', ['气胸']],
      ['血压不高血脂高', ['高血脂']],
      ['没有糖尿病并发症', ['糖尿病']],
      ['高血压没有吃药', ['高血压']],
      ['除了气胸都没有', ['气胸']],
      ['以前没有气胸，去年查出气胸', ['气胸']],
      ['我是不是气胸还不确定', ['气胸']],
      ['不知道有没有气胸', ['气胸']],
      ['不能排除气胸', ['气胸']],
    ];
    for (const [text, expected] of cases) {
      expect(await diseasesOf(text), text).toEqual(expected);
    }
  });

  it('跨词拼出的病名与疫苗名不算疾病', async () => {
    for (const text of [
      '运动后喘气胸闷',
      '裸眼远视力1.0',
      '从事物流产品销售',
      '空腹水平血糖5.2',
      '结节消失明显',
      '血便常规正常',
      '尿蛋白尿酸都正常',
      '无其他神经症状',
      '打过乙肝疫苗和肺炎球菌疫苗',
    ]) {
      expect(await diseasesOf(text), text).toEqual([]);
    }
    // 相近写法里真实的疾病不受影响
    expect(await diseasesOf('去年发生气胸，胸闷')).toEqual(['气胸']);
    expect(await diseasesOf('肺炎住过院，打过疫苗')).toEqual(['肺炎']);
  });

  it('回归 R676-678 隔离：吸烟饮酒只进生活习惯槽位', async () => {
    for (const text of ['我吸烟，也饮酒', '有吸烟史和饮酒史', '长期抽烟喝酒', '吸烟', '饮酒']) {
      const facts = await extractOffline(text);
      expect(facts.diseases, text).toEqual([]);
      for (const productType of PRODUCT_TYPES) {
        const decision = evaluateUnderwriting({ productType, facts, rules: ALL_RULES });
        expect(decision.finalConclusion, `${productType} ${text}`).toBe('标准体承保');
      }
    }
    const facts = await extractOffline('我吸烟，也饮酒');
    expect([facts.smoking, facts.drinking]).toEqual(['是', '是']);

    // 后台以其他写法新建的同类规则同样不得进入疾病列表
    const variants = ['抽烟', '喝酒', '吸烟史'].map((name, i) =>
      buildRule(`疾病患有${name}`, { ruleCode: `UW-TEST-10${i}` })
    );
    expect(await diseasesOf('我抽烟喝酒，有吸烟史', [...ALL_RULES, ...variants])).toEqual([]);
    // 酒精依赖是真实疾病，须照常识别
    expect(await diseasesOf('有酒精依赖')).toEqual(['酒精依赖']);
  });
});
