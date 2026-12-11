import type { CustomerFacts } from '@/core/types';

/** 基础必填要素的采集进度，仅用于界面显示；口径与对话状态机的基础槽位一致 */
export function listFactSlots(facts: CustomerFacts): Array<{ label: string; known: boolean }> {
  return [
    { label: '年龄', known: facts.age !== undefined },
    { label: '性别', known: Boolean(facts.gender) },
    { label: '职业', known: facts.occupationClass !== undefined },
    {
      label: '身高体重',
      known:
        facts.bmi !== undefined || (facts.heightCm !== undefined && facts.weightKg !== undefined),
    },
    { label: '吸烟', known: Boolean(facts.smoking) },
    { label: '饮酒', known: Boolean(facts.drinking) },
    { label: '病史', known: facts.hasMedicalHistory !== undefined || facts.diseases.length > 0 },
  ];
}
