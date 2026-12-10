import { maskPhoneNumber, normalizeCustomerFacts } from './normalizer';
import {
  MANDATORY_DISCLAIMER,
  type CustomerFacts,
  type ProductRecord,
  type UnderwritingCaseRecord,
  type UnderwritingDecision,
} from './types';

function pad2(n: number): string {
  return String(n).padStart(2, '0');
}

export function formatLocalDateTime(date = new Date()): string {
  return `${date.getFullYear()}-${pad2(date.getMonth() + 1)}-${pad2(date.getDate())} ${pad2(date.getHours())}:${pad2(date.getMinutes())}:${pad2(date.getSeconds())}`;
}

/**
 * 1:1 对齐《核保结论报告模版.pdf》的「核保要素」拼接格式
 * 示例：年龄: 38，性别: 男性，疾病: 高血压，职业类别: 1，身高: 182cm，体重: 93kg，收缩压: 160，舒张压: 100
 */
export function formatFactsSummary(rawFacts: CustomerFacts): string {
  const f = normalizeCustomerFacts(rawFacts);
  const parts: string[] = [];

  if (f.age !== undefined) parts.push(`年龄: ${f.age}`);
  if (f.gender) {
    const g = f.gender === '男' ? '男性' : f.gender === '女' ? '女性' : f.gender;
    parts.push(`性别: ${g}`);
  }
  if (f.diseases.length > 0) {
    parts.push(`疾病: ${f.diseases.join('、')}`);
  } else {
    parts.push('疾病: 无疾病');
  }
  if (f.occupationClass !== undefined) {
    const occSuffix = f.occupationName ? `（${f.occupationName}）` : '';
    parts.push(`职业类别: ${f.occupationClass}${occSuffix}`);
  }
  if (f.heightCm !== undefined) parts.push(`身高: ${f.heightCm}cm`);
  if (f.weightKg !== undefined) parts.push(`体重: ${f.weightKg}kg`);
  if (f.bmi !== undefined) parts.push(`BMI: ${f.bmi}`);
  if (f.smoking) parts.push(`吸烟: ${f.smoking}`);
  if (f.drinking) parts.push(`饮酒: ${f.drinking}`);
  if (f.diseaseGrade !== undefined) parts.push(`等级: ${f.diseaseGrade}`);
  if (f.diseaseSeverity) parts.push(`病情程度: ${f.diseaseSeverity}`);
  if (f.systolicBp !== undefined) parts.push(`收缩压: ${f.systolicBp}`);
  if (f.diastolicBp !== undefined) parts.push(`舒张压: ${f.diastolicBp}`);
  if (f.onMedication) parts.push(`服药: ${f.onMedication === '是' ? '服药' : '未服药'}`);
  if (f.hasComplications) parts.push(`并发症: ${f.hasComplications}`);
  if (f.tiRadsGrade !== undefined) parts.push(`TI-RADS分级: ${f.tiRadsGrade}`);
  if (f.noduleMaxDiameterMm !== undefined) parts.push(`结节最大径: ${f.noduleMaxDiameterMm}mm`);
  if (f.fastingGlucose !== undefined) parts.push(`空腹血糖: ${f.fastingGlucose}`);
  if (f.hbvStatus) parts.push(`乙肝状态: ${f.hbvStatus}`);
  if (f.liverFunctionNormal) parts.push(`肝功能正常: ${f.liverFunctionNormal}`);

  return parts.length > 0 ? parts.join('，') : '-';
}

/**
 * 构建 100% 满足《核保结论报告模版.pdf》17 主表字段 + 4 列规则详情子表契约的核保案件记录
 */
export function buildUnderwritingCaseRecord(params: {
  caseNo: string;
  sessionId: string;
  taskId: string;
  product: ProductRecord;
  facts: CustomerFacts;
  decision: UnderwritingDecision;
  createdAt?: string;
}): UnderwritingCaseRecord {
  const { caseNo, sessionId, taskId, product, decision } = params;
  const facts = normalizeCustomerFacts(params.facts);
  const ts = params.createdAt || formatLocalDateTime();
  const matchedCodes =
    decision.matchedRules.length > 0
      ? decision.matchedRules.map((r) => r.ruleCode).join('、')
      : '-';

  return {
    id: null,
    caseNo,
    sessionId,
    taskId,
    customerName: facts.customerName?.trim() || '匿名客户',
    customerPhoneMasked: maskPhoneNumber(facts.customerPhone),
    productName: product.name,
    productCode: product.code,
    productType: product.productType,
    autoConclusion: decision.autoConclusion,
    finalConclusion: decision.finalConclusion,
    factsSummary: formatFactsSummary(facts),
    facts,
    exclusionParts: decision.exclusionPartsText || '-',
    extraRateInfo: decision.extraRateInfo || '-',
    deferMonthsInfo: decision.deferMonthsInfo || '-',
    transferToHuman: decision.transferToHuman,
    workOrderNo: '-',
    matchedRuleCodes: matchedCodes,
    matchedRules: decision.matchedRules,
    unmatchedAnomalies: decision.unmatchedAnomalies,
    disclaimer: MANDATORY_DISCLAIMER,
    reviewStatus: '待复核',
    reviewerName: '',
    reviewNote: '',
    createdAt: ts,
    updatedAt: ts,
  };
}
