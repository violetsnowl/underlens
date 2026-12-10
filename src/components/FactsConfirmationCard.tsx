import { useState } from 'react';
import { CheckCircle2, Plus, ShieldCheck, X } from 'lucide-react';
import {
  calculateBmi,
  calculateHypertensionGrade,
  normalizeCustomerFacts,
  normalizeDiseaseName,
} from '@/core/normalizer';
import type { CustomerFacts } from '@/core/types';

interface FactsConfirmationCardProps {
  facts: CustomerFacts;
  readyHighlight: boolean;
  onChange: (nextFacts: CustomerFacts) => void;
  onConfirmEvaluate: () => void;
  evaluating?: boolean;
}

export function FactsConfirmationCard({
  facts,
  readyHighlight,
  onChange,
  onConfirmEvaluate,
  evaluating = false,
}: FactsConfirmationCardProps) {
  const [newDiseaseInput, setNewDiseaseInput] = useState('');
  const norm = normalizeCustomerFacts(facts);
  const autoBmi = norm.bmi ?? calculateBmi(norm.heightCm, norm.weightKg);
  const autoBpGrade =
    norm.diseaseGrade ?? calculateHypertensionGrade(norm.systolicBp, norm.diastolicBp);

  const patch = (partial: Partial<CustomerFacts>) => {
    const merged: CustomerFacts = { ...norm, ...partial };
    // 身高体重被修改时重算 BMI
    if ('heightCm' in partial || 'weightKg' in partial) {
      merged.bmi = calculateBmi(merged.heightCm, merged.weightKg);
    }
    if ('systolicBp' in partial || 'diastolicBp' in partial) {
      merged.diseaseGrade = calculateHypertensionGrade(merged.systolicBp, merged.diastolicBp);
    }
    onChange(normalizeCustomerFacts(merged));
  };

  const handleAddDisease = () => {
    const clean = normalizeDiseaseName(newDiseaseInput);
    if (!clean) return;
    if (!norm.diseases.includes(clean)) {
      patch({ diseases: [...norm.diseases, clean], hasMedicalHistory: true });
    }
    setNewDiseaseInput('');
  };

  const handleRemoveDisease = (d: string) => {
    const nextList = norm.diseases.filter((item) => item !== d);
    patch({ diseases: nextList });
  };

  const hasHypertension =
    norm.diseases.includes('高血压') ||
    norm.systolicBp !== undefined ||
    norm.diastolicBp !== undefined;
  const hasThyroid = norm.diseases.includes('甲状腺结节');
  const hasDiabetes = norm.diseases.includes('糖尿病');
  const hasHbv = norm.diseases.includes('乙肝');

  return (
    <div
      className={`bg-white rounded-xl border transition ${
        readyHighlight
          ? 'border-[#0F4C81] ring-2 ring-[#0F4C81]/15'
          : 'border-slate-200'
      }`}
    >
      <div className="px-4 py-3 border-b border-slate-200 flex items-center justify-between gap-2">
        <div className="flex items-center gap-2">
          <ShieldCheck className="w-4 h-4 text-[#0F4C81]" />
          <h3 className="text-sm font-semibold text-slate-900">核保要素确认卡片</h3>
        </div>
        <span
          className={`text-[11px] font-medium px-2 py-0.5 rounded ${
            readyHighlight
              ? 'bg-[#0F4C81]/10 text-[#0F4C81]'
              : 'bg-slate-100 text-slate-600'
          }`}
        >
          {readyHighlight ? '已齐备 · 请核对确认' : '实时采集同步中'}
        </span>
      </div>

      <div className="p-4 space-y-4 text-xs">
        {/* 客户标识（用于报告生成，手机号入库自动脱敏） */}
        <div className="grid grid-cols-2 gap-3">
          <label className="block">
            <span className="text-slate-500">客户称呼（可选）</span>
            <input
              type="text"
              value={norm.customerName || ''}
              onChange={(e) => patch({ customerName: e.target.value })}
              placeholder="匿名客户 / 李某某"
              className="mt-1 w-full px-2.5 py-1.5 rounded-md border border-slate-300 text-slate-900 focus:outline-none focus:border-[#0F4C81]"
            />
          </label>
          <label className="block">
            <span className="text-slate-500">手机号（报告自动脱敏）</span>
            <input
              type="text"
              value={norm.customerPhone || ''}
              onChange={(e) => patch({ customerPhone: e.target.value })}
              placeholder="如 13800000001"
              className="mt-1 w-full px-2.5 py-1.5 rounded-md border border-slate-300 text-slate-900 tabular-nums focus:outline-none focus:border-[#0F4C81]"
            />
          </label>
        </div>

        {/* 核心基础信息 */}
        <div className="grid grid-cols-3 gap-2.5">
          <label className="block">
            <span className="text-slate-500">年龄（岁）</span>
            <input
              type="number"
              min={0}
              max={100}
              value={norm.age ?? ''}
              onChange={(e) =>
                patch({ age: e.target.value === '' ? undefined : Number(e.target.value) })
              }
              placeholder="待填"
              className="mt-1 w-full px-2.5 py-1.5 rounded-md border border-slate-300 tabular-nums focus:outline-none focus:border-[#0F4C81]"
            />
          </label>
          <label className="block">
            <span className="text-slate-500">性别</span>
            <select
              value={norm.gender || ''}
              onChange={(e) => patch({ gender: e.target.value || undefined })}
              className="mt-1 w-full px-2 py-1.5 rounded-md border border-slate-300 bg-white focus:outline-none focus:border-[#0F4C81]"
            >
              <option value="">待选</option>
              <option value="男">男</option>
              <option value="女">女</option>
            </select>
          </label>
          <label className="block">
            <span className="text-slate-500">职业类别</span>
            <select
              value={norm.occupationClass ?? ''}
              onChange={(e) =>
                patch({
                  occupationClass: e.target.value === '' ? undefined : Number(e.target.value),
                })
              }
              className="mt-1 w-full px-2 py-1.5 rounded-md border border-slate-300 bg-white tabular-nums focus:outline-none focus:border-[#0F4C81]"
            >
              <option value="">待选</option>
              {[1, 2, 3, 4, 5, 6].map((lv) => (
                <option key={lv} value={lv}>
                  {lv} 类职业
                </option>
              ))}
            </select>
          </label>
        </div>

        {/* 身高体重与自动算出的 BMI */}
        <div className="grid grid-cols-3 gap-2.5">
          <label className="block">
            <span className="text-slate-500">身高 (cm)</span>
            <input
              type="number"
              step="0.5"
              value={norm.heightCm ?? ''}
              onChange={(e) =>
                patch({ heightCm: e.target.value === '' ? undefined : Number(e.target.value) })
              }
              placeholder="175"
              className="mt-1 w-full px-2.5 py-1.5 rounded-md border border-slate-300 tabular-nums focus:outline-none focus:border-[#0F4C81]"
            />
          </label>
          <label className="block">
            <span className="text-slate-500">体重 (kg)</span>
            <input
              type="number"
              step="0.5"
              value={norm.weightKg ?? ''}
              onChange={(e) =>
                patch({ weightKg: e.target.value === '' ? undefined : Number(e.target.value) })
              }
              placeholder="70"
              className="mt-1 w-full px-2.5 py-1.5 rounded-md border border-slate-300 tabular-nums focus:outline-none focus:border-[#0F4C81]"
            />
          </label>
          <div className="block">
            <span className="text-slate-500">自动计算 BMI</span>
            <div
              className={`mt-1 px-2.5 py-1.5 rounded-md border font-medium tabular-nums ${
                autoBmi === undefined
                  ? 'bg-slate-50 border-slate-200 text-slate-400'
                  : autoBmi >= 27
                    ? 'bg-amber-50 border-amber-200 text-amber-800'
                    : 'bg-emerald-50 border-emerald-200 text-emerald-800'
              }`}
            >
              {autoBmi !== undefined ? autoBmi.toFixed(1) : '-'}
            </div>
          </div>
        </div>

        {/* 生活习惯与病情程度 */}
        <div className="grid grid-cols-3 gap-2.5">
          <label className="block">
            <span className="text-slate-500">是否吸烟</span>
            <select
              value={norm.smoking || ''}
              onChange={(e) =>
                patch({ smoking: (e.target.value || undefined) as '是' | '否' | undefined })
              }
              className="mt-1 w-full px-2 py-1.5 rounded-md border border-slate-300 bg-white focus:outline-none focus:border-[#0F4C81]"
            >
              <option value="">待选</option>
              <option value="否">否</option>
              <option value="是">是</option>
            </select>
          </label>
          <label className="block">
            <span className="text-slate-500">是否饮酒</span>
            <select
              value={norm.drinking || ''}
              onChange={(e) =>
                patch({ drinking: (e.target.value || undefined) as '是' | '否' | undefined })
              }
              className="mt-1 w-full px-2 py-1.5 rounded-md border border-slate-300 bg-white focus:outline-none focus:border-[#0F4C81]"
            >
              <option value="">待选</option>
              <option value="否">否</option>
              <option value="是">是</option>
            </select>
          </label>
          <label className="block">
            <span className="text-slate-500">病情程度</span>
            <select
              value={norm.diseaseSeverity || ''}
              onChange={(e) => patch({ diseaseSeverity: e.target.value || undefined })}
              className="mt-1 w-full px-2 py-1.5 rounded-md border border-slate-300 bg-white focus:outline-none focus:border-[#0F4C81]"
            >
              <option value="">未区分</option>
              <option value="轻度">轻度</option>
              <option value="中度">中度</option>
              <option value="重度">重度</option>
            </select>
          </label>
        </div>

        {/* 已识别标准疾病标签 */}
        <div>
          <div className="text-slate-500 mb-1.5">已识别健康异常 / 疾病（规范化实体）</div>
          <div className="flex flex-wrap gap-1.5 mb-2">
            {norm.diseases.length === 0 ? (
              <span className="text-slate-400">暂无已登记疾病（若健康无异常可直接确认）</span>
            ) : (
              norm.diseases.map((d) => (
                <span
                  key={d}
                  className="inline-flex items-center gap-1 px-2 py-0.5 rounded-md bg-slate-100 text-slate-800 border border-slate-200 font-medium"
                >
                  {d}
                  <button
                    type="button"
                    onClick={() => handleRemoveDisease(d)}
                    className="text-slate-400 hover:text-rose-600"
                    aria-label={`移除 ${d}`}
                  >
                    <X className="w-3 h-3" />
                  </button>
                </span>
              ))
            )}
          </div>
          <div className="flex gap-1.5">
            <input
              type="text"
              value={newDiseaseInput}
              onChange={(e) => setNewDiseaseInput(e.target.value)}
              onKeyDown={(e) => {
                if (e.key === 'Enter') {
                  e.preventDefault();
                  handleAddDisease();
                }
              }}
              placeholder="手动补充疾病名称（如 高血压、肾囊肿）"
              className="flex-1 px-2.5 py-1.5 rounded-md border border-slate-300 focus:outline-none focus:border-[#0F4C81]"
            />
            <button
              type="button"
              onClick={handleAddDisease}
              className="inline-flex items-center gap-1 px-2.5 py-1.5 rounded-md border border-slate-300 bg-slate-50 text-slate-700 hover:bg-slate-100 transition"
            >
              <Plus className="w-3.5 h-3.5" />
              添加
            </button>
          </div>
        </div>

        {/* 条件显现的专项医学指标（高血压 / 甲状腺结节 / 糖尿病 / 乙肝） */}
        {hasHypertension && (
          <div className="p-3 rounded-lg bg-[#F6F8FA] border border-slate-200 space-y-2.5">
            <div className="flex items-center justify-between">
              <span className="font-medium text-slate-800">血压与高血压指标</span>
              {autoBpGrade !== undefined && (
                <span className="text-[11px] font-medium px-2 py-0.5 rounded bg-amber-50 text-amber-800 border border-amber-200">
                  自动判级：{autoBpGrade} 级
                </span>
              )}
            </div>
            <div className="grid grid-cols-2 gap-2.5">
              <label className="block">
                <span className="text-slate-500">收缩压 (mmHg)</span>
                <input
                  type="number"
                  value={norm.systolicBp ?? ''}
                  onChange={(e) =>
                    patch({ systolicBp: e.target.value === '' ? undefined : Number(e.target.value) })
                  }
                  className="mt-1 w-full px-2 py-1 rounded border border-slate-300 bg-white tabular-nums"
                />
              </label>
              <label className="block">
                <span className="text-slate-500">舒张压 (mmHg)</span>
                <input
                  type="number"
                  value={norm.diastolicBp ?? ''}
                  onChange={(e) =>
                    patch({ diastolicBp: e.target.value === '' ? undefined : Number(e.target.value) })
                  }
                  className="mt-1 w-full px-2 py-1 rounded border border-slate-300 bg-white tabular-nums"
                />
              </label>
              <label className="block">
                <span className="text-slate-500">是否服药</span>
                <select
                  value={norm.onMedication || ''}
                  onChange={(e) =>
                    patch({ onMedication: (e.target.value || undefined) as '是' | '否' | undefined })
                  }
                  className="mt-1 w-full px-2 py-1 rounded border border-slate-300 bg-white"
                >
                  <option value="">未填</option>
                  <option value="否">否</option>
                  <option value="是">是</option>
                </select>
              </label>
              <label className="block">
                <span className="text-slate-500">是否有并发症</span>
                <select
                  value={norm.hasComplications || ''}
                  onChange={(e) =>
                    patch({
                      hasComplications: (e.target.value || undefined) as '是' | '否' | undefined,
                    })
                  }
                  className="mt-1 w-full px-2 py-1 rounded border border-slate-300 bg-white"
                >
                  <option value="">未填</option>
                  <option value="否">否</option>
                  <option value="是">是</option>
                </select>
              </label>
            </div>
          </div>
        )}

        {hasThyroid && (
          <div className="p-3 rounded-lg bg-[#F6F8FA] border border-slate-200 grid grid-cols-2 gap-2.5">
            <label className="block">
              <span className="text-slate-500">TI-RADS 分级</span>
              <input
                type="number"
                min={1}
                max={6}
                value={norm.tiRadsGrade ?? ''}
                onChange={(e) =>
                  patch({ tiRadsGrade: e.target.value === '' ? undefined : Number(e.target.value) })
                }
                className="mt-1 w-full px-2 py-1 rounded border border-slate-300 bg-white tabular-nums"
              />
            </label>
            <label className="block">
              <span className="text-slate-500">结节最大径 (mm)</span>
              <input
                type="number"
                step="0.5"
                value={norm.noduleMaxDiameterMm ?? ''}
                onChange={(e) =>
                  patch({
                    noduleMaxDiameterMm: e.target.value === '' ? undefined : Number(e.target.value),
                  })
                }
                className="mt-1 w-full px-2 py-1 rounded border border-slate-300 bg-white tabular-nums"
              />
            </label>
          </div>
        )}

        {hasDiabetes && (
          <div className="p-3 rounded-lg bg-[#F6F8FA] border border-slate-200 grid grid-cols-2 gap-2.5">
            <label className="block">
              <span className="text-slate-500">空腹血糖 (mmol/L)</span>
              <input
                type="number"
                step="0.1"
                value={norm.fastingGlucose ?? ''}
                onChange={(e) =>
                  patch({
                    fastingGlucose: e.target.value === '' ? undefined : Number(e.target.value),
                  })
                }
                className="mt-1 w-full px-2 py-1 rounded border border-slate-300 bg-white tabular-nums"
              />
            </label>
            <label className="block">
              <span className="text-slate-500">是否有并发症</span>
              <select
                value={norm.hasComplications || ''}
                onChange={(e) =>
                  patch({
                    hasComplications: (e.target.value || undefined) as '是' | '否' | undefined,
                  })
                }
                className="mt-1 w-full px-2 py-1 rounded border border-slate-300 bg-white"
              >
                <option value="">未填</option>
                <option value="否">否</option>
                <option value="是">是</option>
              </select>
            </label>
          </div>
        )}

        {hasHbv && (
          <div className="p-3 rounded-lg bg-[#F6F8FA] border border-slate-200 grid grid-cols-2 gap-2.5">
            <label className="block">
              <span className="text-slate-500">乙肝状态</span>
              <select
                value={norm.hbvStatus || ''}
                onChange={(e) => patch({ hbvStatus: e.target.value || undefined })}
                className="mt-1 w-full px-2 py-1 rounded border border-slate-300 bg-white"
              >
                <option value="">未选</option>
                <option value="小三阳">小三阳</option>
                <option value="大三阳">大三阳</option>
                <option value="病毒携带者">病毒携带者</option>
              </select>
            </label>
            <label className="block">
              <span className="text-slate-500">肝功能正常</span>
              <select
                value={norm.liverFunctionNormal || ''}
                onChange={(e) =>
                  patch({
                    liverFunctionNormal: (e.target.value || undefined) as '是' | '否' | undefined,
                  })
                }
                className="mt-1 w-full px-2 py-1 rounded border border-slate-300 bg-white"
              >
                <option value="">未选</option>
                <option value="是">是</option>
                <option value="否">否</option>
              </select>
            </label>
          </div>
        )}

        {/* 体检报告提取的原始阳性项留痕 */}
        {norm.rawAnomalies.length > 0 && (
          <div className="p-3 rounded-lg bg-amber-50/70 border border-amber-200/80">
            <div className="font-medium text-amber-900 mb-1">体检报告检出阳性结论</div>
            <div className="flex flex-wrap gap-1.5">
              {norm.rawAnomalies.map((a) => (
                <span
                  key={a}
                  className="px-2 py-0.5 rounded bg-white border border-amber-200 text-amber-900 text-[11px]"
                >
                  {a}
                </span>
              ))}
            </div>
          </div>
        )}

        {/* 精细追问树已回答轨迹 */}
        {Object.keys(norm.treeAnswers || {}).length > 0 && (
          <div className="p-3 rounded-lg bg-sky-50/70 border border-sky-200/80 space-y-1">
            <div className="font-medium text-sky-900">精细追问树回答记录</div>
            {Object.entries(norm.treeAnswers).map(([dis, ans]) => (
              <div key={dis} className="text-[11px] text-sky-900">
                <strong>{dis}</strong>：{ans.join(' → ')}
              </div>
            ))}
          </div>
        )}

        {/* 必经确认提交按钮 */}
        <button
          type="button"
          disabled={evaluating}
          onClick={onConfirmEvaluate}
          className="w-full py-2.5 px-4 rounded-lg text-sm font-medium bg-[#0F4C81] text-white hover:bg-[#0B3B66] disabled:opacity-50 inline-flex items-center justify-center gap-2 transition"
        >
          <CheckCircle2 className="w-4 h-4" />
          确认无误并获取预核保结论
        </button>
        <p className="text-[11px] text-slate-500 text-center">
          结论将 100% 由本地确定性规则引擎与精细核保树计算产出，大模型不参与裁决
        </p>
      </div>
    </div>
  );
}
