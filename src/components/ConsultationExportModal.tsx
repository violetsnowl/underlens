import { useState } from 'react';
import { Check, Copy, Download, Printer, UserSquare2, X } from 'lucide-react';
import { formatFactsSummary } from '@/core/reportContract';
import type {
  CustomerFacts,
  ProductRecord,
  SalesCardConfig,
  UnderwritingDecision,
} from '@/core/types';
import { ConclusionBadge } from './ConclusionBadge';

interface ConsultationExportModalProps {
  open: boolean;
  onClose: () => void;
  product: ProductRecord;
  facts: CustomerFacts;
  decision: UnderwritingDecision;
  salesCard: SalesCardConfig;
  onSaveSalesCard: (card: SalesCardConfig) => Promise<void>;
}

export function ConsultationExportModal({
  open,
  onClose,
  product,
  facts,
  decision,
  salesCard,
  onSaveSalesCard,
}: ConsultationExportModalProps) {
  const [includeConclusion, setIncludeConclusion] = useState(true);
  const [includePopCards, setIncludePopCards] = useState(true);
  const [includeDocList, setIncludeDocList] = useState(true);
  const [includeSalesCard, setIncludeSalesCard] = useState(true);
  const [cardDraft, setCardDraft] = useState<SalesCardConfig>(salesCard);
  const [editingCard, setEditingCard] = useState(false);
  const [copied, setCopied] = useState(false);

  if (!open) return null;

  const buildShareText = (): string => {
    const lines: string[] = [
      `【核镜 UnderLens · 预核保参考咨询单】`,
      `咨询产品：${product.name}（${product.code} / ${product.productType}）`,
      `核保要素：${formatFactsSummary(facts)}`,
    ];

    if (includeConclusion) {
      lines.push(
        '',
        `一、预核保参考结论：${decision.finalConclusion}${decision.transferToHuman ? '（建议转人工复核）' : ''}`
      );
      if (decision.extraRateInfo !== '-') lines.push(`· 加费信息：${decision.extraRateInfo}`);
      if (decision.exclusionPartsText !== '-') lines.push(`· 除外部位：${decision.exclusionPartsText}`);
      if (decision.deferMonthsInfo !== '-') lines.push(`· 延期月数：${decision.deferMonthsInfo}`);
      if (decision.matchedRules.length > 0) {
        lines.push('· 命中规则依据：');
        for (const r of decision.matchedRules) {
          lines.push(`  - [${r.ruleCode}] ${r.ruleName}：${r.description}（命中：${r.hitFacts.join('，')}）`);
        }
      }
      if (decision.transferReasons.length > 0) {
        lines.push(`· 人工关注提醒：${decision.transferReasons.join('；')}`);
      }
    }

    if (includePopCards && decision.popCards.length > 0) {
      lines.push('', '二、相关健康异常医学科普');
      for (const c of decision.popCards) {
        lines.push(`· ${c.diseaseName}：${c.summary}`);
        lines.push(`  出处：${c.authoritySource}（${c.authorityUrl || '权威指南'}，更新 ${c.updatedAt}）`);
      }
    }

    if (includeDocList && decision.requiredDocsSummary.length > 0) {
      lines.push('', '三、正式投保建议准备资料清单');
      for (const item of decision.requiredDocsSummary) {
        lines.push(`· ${item.disease}：${item.docs.join('；')}`);
        if (item.missingImpact) lines.push(`  缺失影响：${item.missingImpact}`);
      }
    }

    lines.push('', `免责声明：${decision.disclaimer}`);

    if (includeSalesCard) {
      lines.push(
        '',
        '——— 专属服务顾问 ———',
        `${cardDraft.name} · ${cardDraft.title}（${cardDraft.company}）`,
        `电话：${cardDraft.phone} | 微信：${cardDraft.wechat}`,
        cardDraft.slogan
      );
    }

    return lines.join('\n');
  };

  const handleCopyText = async () => {
    await navigator.clipboard.writeText(buildShareText());
    setCopied(true);
    setTimeout(() => setCopied(false), 2000);
  };

  const handleDownloadHtml = () => {
    const htmlContent = `<!doctype html><html lang="zh-CN"><head><meta charset="utf-8"><title>${product.name}-预核保咨询单</title><style>body{font-family:"Microsoft YaHei UI",sans-serif;max-width:760px;margin:32px auto;color:#0f172a;line-height:1.6;padding:0 20px}h1{font-size:20px;border-bottom:2px solid #0f4c81;padding-bottom:10px}h2{font-size:15px;color:#0f4c81;margin-top:22px}.box{background:#f8fafc;border:1px solid #e2e8f0;border-radius:8px;padding:12px 16px;margin:10px 0}.card{border:1px solid #0f4c81;border-radius:10px;padding:14px 18px;background:#f0f6fc;margin-top:20px}.muted{color:#64748b;font-size:12px}</style></head><body><h1>核镜 UnderLens · 预核保参考咨询单</h1><p><strong>咨询产品：</strong>${product.name}（${product.code} / ${product.productType}）<br><strong>核保要素：</strong>${formatFactsSummary(facts)}</p>${
      includeConclusion
        ? `<h2>一、预核保参考结论</h2><div class="box"><p><strong>结论：</strong>${decision.finalConclusion}${decision.transferToHuman ? '（建议转人工核保）' : ''}</p><p>加费：${decision.extraRateInfo} ｜ 除外：${decision.exclusionPartsText} ｜ 延期：${decision.deferMonthsInfo}</p><ul>${decision.matchedRules.map((r) => `<li><strong>[${r.ruleCode}] ${r.ruleName}</strong>：${r.description}（命中：${r.hitFacts.join('，')}）</li>`).join('')}</ul></div>`
        : ''
    }${
      includePopCards && decision.popCards.length > 0
        ? `<h2>二、医学科普说明</h2>${decision.popCards.map((c) => `<div class="box"><strong>${c.diseaseName}</strong><p>${c.summary}</p><div class="muted">来源：${c.authoritySource}（${c.authorityUrl}，更新 ${c.updatedAt}）</div></div>`).join('')}`
        : ''
    }${
      includeDocList && decision.requiredDocsSummary.length > 0
        ? `<h2>三、正式投保建议准备资料</h2>${decision.requiredDocsSummary.map((d) => `<div class="box"><strong>${d.disease}</strong><ul>${d.docs.map((x) => `<li>${x}</li>`).join('')}</ul><div class="muted">缺失影响：${d.missingImpact}</div></div>`).join('')}`
        : ''
    }<p class="muted">免责声明：${decision.disclaimer}</p>${
      includeSalesCard
        ? `<div class="card"><strong>${cardDraft.name}</strong> · ${cardDraft.title}（${cardDraft.company}）<br>电话：${cardDraft.phone} ｜ 微信：${cardDraft.wechat}<br><span class="muted">${cardDraft.slogan}</span></div>`
        : ''
    }</body></html>`;
    const blob = new Blob([htmlContent], { type: 'text/html;charset=utf-8' });
    const url = URL.createObjectURL(blob);
    const a = document.createElement('a');
    a.href = url;
    a.download = `UnderLens-预核保咨询单-${product.code}.html`;
    a.click();
    URL.revokeObjectURL(url);
  };

  return (
    <div
      className="fixed inset-0 z-50 bg-slate-950/40 flex items-center justify-center p-4"
      onClick={(e) => {
        if (e.target === e.currentTarget) onClose();
      }}
    >
      <div className="bg-white rounded-xl border border-slate-200 w-full max-w-3xl max-h-[88vh] flex flex-col overflow-hidden">
        <div className="px-5 py-3.5 border-b border-slate-200 flex items-center justify-between no-print">
          <div>
            <h3 className="text-sm font-semibold text-slate-900">
              整合咨询单导出与转发（可按需勾选内容与销售电子名片）
            </h3>
            <p className="text-xs text-slate-500">支持复制转发微信、下载独立图文咨询单或直接打印为 PDF</p>
          </div>
          <button
            type="button"
            onClick={onClose}
            className="p-1.5 rounded-lg text-slate-500 hover:bg-slate-100"
          >
            <X className="w-4 h-4" />
          </button>
        </div>

        {/* 勾选控制栏 */}
        <div className="px-5 py-3 bg-[#F8FAFC] border-b border-slate-200 flex flex-wrap items-center justify-between gap-3 text-xs no-print">
          <div className="flex flex-wrap items-center gap-4">
            <label className="inline-flex items-center gap-1.5 cursor-pointer">
              <input
                type="checkbox"
                checked={includeConclusion}
                onChange={(e) => setIncludeConclusion(e.target.checked)}
              />
              预核保结论与依据
            </label>
            <label className="inline-flex items-center gap-1.5 cursor-pointer">
              <input
                type="checkbox"
                checked={includePopCards}
                onChange={(e) => setIncludePopCards(e.target.checked)}
              />
              医学科普卡（{decision.popCards.length}）
            </label>
            <label className="inline-flex items-center gap-1.5 cursor-pointer">
              <input
                type="checkbox"
                checked={includeDocList}
                onChange={(e) => setIncludeDocList(e.target.checked)}
              />
              核保资料清单
            </label>
            <label className="inline-flex items-center gap-1.5 cursor-pointer font-medium text-[#0F4C81]">
              <input
                type="checkbox"
                checked={includeSalesCard}
                onChange={(e) => setIncludeSalesCard(e.target.checked)}
              />
              附加销售电子名片
            </label>
          </div>
          <button
            type="button"
            onClick={() => setEditingCard((v) => !v)}
            className="inline-flex items-center gap-1 text-[#0F4C81] hover:underline"
          >
            <UserSquare2 className="w-3.5 h-3.5" />
            {editingCard ? '收起名片编辑' : '编辑销售名片'}
          </button>
        </div>

        {/* 销售名片编辑区 */}
        {editingCard && (
          <div className="px-5 py-3 bg-sky-50/50 border-b border-slate-200 grid grid-cols-2 sm:grid-cols-3 gap-2.5 text-xs no-print">
            <input
              type="text"
              value={cardDraft.name}
              onChange={(e) => setCardDraft({ ...cardDraft, name: e.target.value })}
              placeholder="顾问姓名"
              className="px-2.5 py-1.5 rounded border border-slate-300 bg-white"
            />
            <input
              type="text"
              value={cardDraft.title}
              onChange={(e) => setCardDraft({ ...cardDraft, title: e.target.value })}
              placeholder="职务头衔"
              className="px-2.5 py-1.5 rounded border border-slate-300 bg-white"
            />
            <input
              type="text"
              value={cardDraft.company}
              onChange={(e) => setCardDraft({ ...cardDraft, company: e.target.value })}
              placeholder="所属机构"
              className="px-2.5 py-1.5 rounded border border-slate-300 bg-white"
            />
            <input
              type="text"
              value={cardDraft.phone}
              onChange={(e) => setCardDraft({ ...cardDraft, phone: e.target.value })}
              placeholder="联系电话"
              className="px-2.5 py-1.5 rounded border border-slate-300 bg-white"
            />
            <input
              type="text"
              value={cardDraft.wechat}
              onChange={(e) => setCardDraft({ ...cardDraft, wechat: e.target.value })}
              placeholder="微信号"
              className="px-2.5 py-1.5 rounded border border-slate-300 bg-white"
            />
            <button
              type="button"
              onClick={async () => {
                await onSaveSalesCard(cardDraft);
                setEditingCard(false);
              }}
              className="px-3 py-1.5 rounded bg-[#0F4C81] text-white font-medium hover:bg-[#0B3B66]"
            >
              保存默认名片
            </button>
          </div>
        )}

        {/* 咨询单实时预览 */}
        <div className="flex-1 overflow-y-auto bg-white">
          <div className="print-report-sheet p-6 space-y-4 text-xs">
            <div className="border-b border-slate-200 pb-3 flex items-center justify-between">
              <div>
                <h4 className="text-base font-semibold text-slate-900">
                  核镜 UnderLens · 智能预核保参考咨询单
                </h4>
                <div className="text-slate-500 mt-0.5">
                  咨询产品：{product.name}（{product.code} · {product.productType}）
                </div>
              </div>
              <ConclusionBadge conclusion={decision.finalConclusion} size="lg" />
            </div>

            <div className="p-3 rounded-lg bg-[#F8FAFC] border border-slate-200 text-slate-700 leading-relaxed">
              <strong>核保要素摘要：</strong>
              {formatFactsSummary(facts)}
            </div>

            {includeConclusion && (
              <div className="space-y-2">
                <h5 className="font-semibold text-slate-900">一、预核保参考结论与规则溯源</h5>
                <div className="text-slate-700">
                  加费信息：{decision.extraRateInfo} ｜ 除外部位：{decision.exclusionPartsText} ｜ 延期月数：{decision.deferMonthsInfo}
                </div>
                {decision.matchedRules.map((r) => (
                  <div key={r.ruleCode} className="print-keep-together p-2.5 rounded border border-slate-200">
                    <span className="font-mono text-slate-600 mr-1.5">[{r.ruleCode}]</span>
                    <strong>{r.ruleName}</strong>：{r.description}
                  </div>
                ))}
              </div>
            )}

            {includePopCards && decision.popCards.length > 0 && (
              <div className="space-y-2">
                <h5 className="font-semibold text-slate-900">二、医学科普参考</h5>
                {decision.popCards.map((c) => (
                  <div key={c.diseaseName} className="print-keep-together p-2.5 rounded border border-slate-200 space-y-1">
                    <div className="font-medium text-slate-900">{c.diseaseName}</div>
                    <p className="text-slate-700">{c.summary}</p>
                    <div className="text-[11px] text-slate-500">
                      来源：{c.authoritySource} · 更新时间 {c.updatedAt}
                    </div>
                  </div>
                ))}
              </div>
            )}

            {includeDocList && decision.requiredDocsSummary.length > 0 && (
              <div className="space-y-2">
                <h5 className="font-semibold text-slate-900">三、正式投保建议准备资料</h5>
                {decision.requiredDocsSummary.map((d) => (
                  <div key={d.disease} className="print-keep-together p-2.5 rounded border border-slate-200">
                    <div className="font-medium text-slate-900">{d.disease}</div>
                    <div className="text-slate-700 mt-0.5">{d.docs.join('；')}</div>
                    <div className="text-[11px] text-amber-800 mt-1">缺失影响：{d.missingImpact}</div>
                  </div>
                ))}
              </div>
            )}

            <div className="text-[11px] text-slate-500 border-t border-slate-200 pt-2">
              免责声明：{decision.disclaimer}
            </div>

            {includeSalesCard && (
              <div className="print-keep-together p-4 rounded-xl bg-[#F0F6FC] border border-[#0F4C81]/30 flex flex-wrap items-center justify-between gap-3">
                <div>
                  <div className="text-sm font-semibold text-[#0F4C81]">
                    {cardDraft.name} · <span className="font-normal text-slate-700">{cardDraft.title}</span>
                  </div>
                  <div className="text-xs text-slate-600 mt-0.5">{cardDraft.company}</div>
                  <div className="text-[11px] text-slate-500 mt-1">{cardDraft.slogan}</div>
                </div>
                <div className="text-right text-xs text-slate-700 tabular-nums">
                  <div>电话：{cardDraft.phone}</div>
                  <div>微信：{cardDraft.wechat}</div>
                </div>
              </div>
            )}
          </div>
        </div>

        {/* 底部导出动作 */}
        <div className="px-5 py-3.5 border-t border-slate-200 bg-[#F8FAFC] flex flex-wrap items-center justify-end gap-2.5 no-print">
          <button
            type="button"
            onClick={handleCopyText}
            className="inline-flex items-center gap-1.5 px-3.5 py-2 rounded-lg text-xs font-medium border border-slate-300 bg-white text-slate-800 hover:bg-slate-50 transition"
          >
            {copied ? <Check className="w-3.5 h-3.5 text-emerald-600" /> : <Copy className="w-3.5 h-3.5" />}
            {copied ? '已复制转发文案' : '复制转发文案'}
          </button>
          <button
            type="button"
            onClick={handleDownloadHtml}
            className="inline-flex items-center gap-1.5 px-3.5 py-2 rounded-lg text-xs font-medium border border-slate-300 bg-white text-slate-800 hover:bg-slate-50 transition"
          >
            <Download className="w-3.5 h-3.5" />
            下载图文咨询单
          </button>
          <button
            type="button"
            onClick={() => window.print()}
            className="inline-flex items-center gap-1.5 px-3.5 py-2 rounded-lg text-xs font-medium bg-[#0F4C81] text-white hover:bg-[#0B3B66] transition"
          >
            <Printer className="w-3.5 h-3.5" />
            打印 / 另存 PDF
          </button>
        </div>
      </div>
    </div>
  );
}
