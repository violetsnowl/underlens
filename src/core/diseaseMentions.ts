import { normalizeDiseaseName } from './normalizer';
import { DISEASE_SYNONYMS, SEED_DISEASE_TREES } from './seedData';
import type { RuleRecord } from './types';

/**
 * 从客户原话中识别疾病名（离线兜底与远端模型的本地底盘共用）。
 *
 * 取舍原则：漏记会让系统误判为标准体，误记则会显示在确认卡上、客户可以删除，
 * 因此只有明确的否认才不记录，含义不明时一律记录。
 */

/** 规则库之外也须始终识别的高频疾病 */
const COMMON_DISEASES = [
  '高血压',
  '糖尿病',
  '甲状腺结节',
  '脂肪肝',
  '乙肝',
  '哮喘',
  '高血脂',
  '高尿酸血症',
  '慢性胃炎',
  '下肢静脉曲张',
  '食道静脉曲张',
  '肺结节',
  '癌症史',
  '乳腺结节',
  '抑郁症',
];

/** 生活习惯：规则表 R676–678 误填在疾病列，只能进入是否吸烟 / 是否饮酒槽位 */
const LIFESTYLE_TERMS = ['吸烟', '抽烟', '饮酒', '喝酒'];
const LIFESTYLE_PATTERN = /^(?:吸烟|抽烟|饮酒|喝酒)史?$/;

/** 字面只差一两个字、却会被拆成另一种疾病的说法 */
const CONFUSABLE_ALIASES: Record<string, string> = {
  不完全性左束支传导阻滞: '不完全左束支传导阻滞',
  妊娠糖尿病: '妊娠期糖尿病',
  妊娠高血压: '妊娠期高血压',
};

/** 包含病名字样、但与疾病无关的上下文（多为两个词首尾相接拼出的两字病名） */
const NON_DISEASE_CONTEXTS = [
  /(?:[甲乙丙丁戊]肝|肺炎(?:链?球菌)?(?:多糖|结合)?)疫苗/g,
  /[喘吸呼叹憋透换通]气胸[闷痛片]/g, // 喘气 + 胸闷
  /远视[力频角野]/g, // 远视力 1.0
  /流产[品业]/g, // 物流 + 产品
  /空腹水/g, // 空腹 + 水平
  /[消丧遗]失明[显细确]/g, // 消失 + 明显
  /血便常规|便血常规/g, // 血、便常规
  /蛋白尿[酸素]/g, // 蛋白、尿酸
  /神经症状/g,
];

/** 并列病名之间的连接：“高血压、糖尿病史”“高血压和糖尿病”；逗号与空格不算并列 */
const LIST_JOINER = /^(?:病史|病|史|症)?(?:\s*(?:[、/／]|以及|或者|[和与及或跟])\s*)?$/;

/** 紧邻病名之前的否认：“没有 / 无 / 从没得过 / 未见明显 / 否认”；“有没有”“是不是”属于疑问，不算否认 */
const DENIED_BEFORE =
  /(?:(?<!有)(?:没有|没|无)|(?<!是)不是|未|否认)(?:有过?|得过?|患过?|患有|查出|检出|发现|出现过?|见|过|任何|明显的?|什么|既往|合并|伴有?)*$/;

/** “除了气胸都没有”中的气胸是承认 */
const EXCEPTED_BEFORE = /除了?(?:有|得过|患过|患有)?$/;

/** “没有气胸复发”“没有糖尿病并发症”否认的不是疾病本身，“已经没有气胸了”说明曾经患过 */
const PRESENCE_IMPLIED_AFTER = /^病?的?(?:并发症|复发|后遗症|加重|恶化|转移|了)/;

/** 病名之后的否认：“气胸没有”“高血压：无”；“气胸没有复发”“高血压：无并发症”不算 */
const DENIED_AFTER =
  /^(?:病史|病|史|症)?(?:\s*[:：]\s*(?:没有|无|否)(?![\u4e00-\u9fff])|(?:也?没有|也?没得过|未见|未发现|阴性)(?=$|[，,。；;、！!？?]))/;

/** 对整组并列病名的否认：“高血压、糖尿病都没有” */
const ALL_DENIED_AFTER =
  /^(?:病史|病|史|症)?(?:也?都|均|全)(?:没有|没得过|无)(?=$|[，,。；;、！!？?])/;

interface DiseaseMention {
  start: number;
  end: number;
  /** 标准病名；null 表示生活习惯，只参与并列关系判断，不输出 */
  name: string | null;
}

/**
 * 汇总当前启用规则中「疾病」条件用到的病名，含后台新建与 Excel / JSON 导入的规则
 */
export function collectRuleDiseaseNames(rules: RuleRecord[]): string[] {
  const names = new Set<string>();
  for (const rule of rules) {
    if (!rule.enabled) continue;
    for (const clause of [...rule.andClauses, ...rule.orClauses]) {
      if (clause.field !== '疾病') continue;
      const name = normalizeDiseaseName(String(clause.value));
      if (name) names.add(name);
    }
  }
  return Array.from(names);
}

/** 说法 -> 标准病名（生活习惯为 null），长词在前 */
function buildCandidates(knownDiseases: string[]): Array<[string, string | null]> {
  const candidates = new Map<string, string | null>();
  for (const term of [
    ...SEED_DISEASE_TREES.map((d) => d.name),
    ...Object.keys(DISEASE_SYNONYMS),
    ...COMMON_DISEASES,
    ...knownDiseases,
  ]) {
    const name = normalizeDiseaseName(term);
    if (term.length >= 2 && !LIFESTYLE_PATTERN.test(term) && !LIFESTYLE_PATTERN.test(name)) {
      candidates.set(term, name);
    }
  }
  for (const [term, name] of Object.entries(CONFUSABLE_ALIASES)) candidates.set(term, name);
  for (const term of LIFESTYLE_TERMS) candidates.set(term, null);
  return Array.from(candidates).sort((a, b) => b[0].length - a[0].length);
}

/** 忽略西文大小写，并允许中英文之间有空格（“IgA 肾病”“1 型糖尿病”） */
function toPattern(term: string): RegExp {
  const source = term
    .replace(/[.*+?^${}()|[\]\\]/g, '\\$&')
    .replace(/([a-z0-9])(?=[\u4e00-\u9fff])/gi, '$1\\s*');
  return new RegExp(source, 'gi');
}

/** 长词优先并占位：已归入长病名的文字，不再拆出其中的短病名 */
function findMentions(text: string, knownDiseases: string[]): DiseaseMention[] {
  const mentions: DiseaseMention[] = [];
  for (const [term, name] of buildCandidates(knownDiseases)) {
    for (const m of text.matchAll(toPattern(term))) {
      const start = m.index;
      const end = start + m[0].length;
      if (mentions.some((other) => start < other.end && other.start < end)) continue;
      // “非酒精性脂肪肝”“不完全性…”与去掉首字后的病名含义相反；其他“不”字多属上一个词，如“血压不高血脂高”
      if (start > 0 && /^(?:非|不完全)/.test(text.slice(start - 1))) continue;
      mentions.push({ start, end, name });
    }
  }
  return mentions.sort((a, b) => a.start - b.start);
}

/** 把并列说出的病名归为一组，否认作用于整组 */
function groupMentions(text: string, mentions: DiseaseMention[]): DiseaseMention[][] {
  const groups: DiseaseMention[][] = [];
  for (const mention of mentions) {
    const group = groups.at(-1);
    const previous = group?.at(-1);
    if (group && previous && LIST_JOINER.test(text.slice(previous.end, mention.start))) {
      group.push(mention);
    } else {
      groups.push([mention]);
    }
  }
  return groups;
}

/**
 * 识别客户承认患有的疾病，返回去重后的标准病名
 */
export function detectDiseases(rawText: string, knownDiseases: string[] = []): string[] {
  // 用等长占位符替换无关上下文，保持位置不变
  const text = NON_DISEASE_CONTEXTS.reduce(
    (acc, pattern) => acc.replace(pattern, (hit) => '\u0000'.repeat(hit.length)),
    rawText
  );

  const detected = new Set<string>();
  for (const group of groupMentions(text, findMentions(text, knownDiseases))) {
    const before = text.slice(0, group[0].start);
    const after = text.slice(group[group.length - 1].end);
    const excepted = EXCEPTED_BEFORE.test(before);

    if (DENIED_BEFORE.test(before) && !PRESENCE_IMPLIED_AFTER.test(after)) continue;
    if (!excepted && ALL_DENIED_AFTER.test(after)) continue;
    const lastDenied = !excepted && DENIED_AFTER.test(after);

    group.forEach(({ name }, i) => {
      if (name && !(lastDenied && i === group.length - 1)) detected.add(name);
    });
  }
  return Array.from(detected);
}
