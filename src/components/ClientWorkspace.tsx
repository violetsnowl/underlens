import { useEffect, useRef, useState } from 'react';
import {
  ArrowLeft,
  ArrowRight,
  FileCheck2,
  FileUp,
  Loader2,
  RotateCcw,
  Send,
  Shield,
  Sparkles,
} from 'lucide-react';
import { evaluateUnderwriting } from '@/core/engine';
import { buildUnderwritingCaseRecord, formatLocalDateTime } from '@/core/reportContract';
import { OFFICIAL_EXAM_REPORT_TRUTH } from '@/core/seedData';
import {
  buildOpeningGreeting,
  computeNextDialogAction,
  createInitialDialogState,
  createInitialFacts,
  mergeCustomerFacts,
} from '@/core/stateMachine';
import type {
  AiProviderProfile,
  CustomerFacts,
  DialogMachineState,
  DiseaseTreeRecord,
  MessageRecord,
  ProductRecord,
  RuleRecord,
  SalesCardConfig,
  SessionRecord,
  UnderwritingCaseRecord,
  UnderwritingDecision,
} from '@/core/types';
import {
  extractExamReportWithProvider,
  extractSlotsWithProvider,
} from '@/services/aiClient';
import { parseUploadedExamFile } from '@/services/pdfExamParser';
import { repository } from '@/services/repository';
import { ConsultationExportModal } from './ConsultationExportModal';
import { DecisionResultPanel } from './DecisionResultPanel';
import { FactsConfirmationCard } from './FactsConfirmationCard';

interface ClientWorkspaceProps {
  products: ProductRecord[];
  rules: RuleRecord[];
  diseaseTrees: DiseaseTreeRecord[];
  activeChatProvider: AiProviderProfile | null;
  activeVisionProvider: AiProviderProfile | null;
  offlineFallbackEnabled: boolean;
  salesCard: SalesCardConfig;
  onSaveSalesCard: (card: SalesCardConfig) => Promise<void>;
  onCaseCreated: (created: UnderwritingCaseRecord) => void;
  onJumpToAdminCases: () => void;
}

const PRODUCT_CATEGORIES = ['全部', '健康险', '重疾险', '寿险', '意外险'] as const;

function makeId(prefix: string): string {
  return `${prefix}-${Date.now().toString(36)}-${Math.random().toString(36).slice(2, 6)}`;
}

export function ClientWorkspace({
  products,
  rules,
  diseaseTrees,
  activeChatProvider,
  activeVisionProvider,
  offlineFallbackEnabled,
  salesCard,
  onSaveSalesCard,
  onCaseCreated,
  onJumpToAdminCases,
}: ClientWorkspaceProps) {
  const [category, setCategory] = useState<(typeof PRODUCT_CATEGORIES)[number]>('全部');
  const [selectedProduct, setSelectedProduct] = useState<ProductRecord | null>(null);

  const [sessionId, setSessionId] = useState<string>('');
  const [messages, setMessages] = useState<MessageRecord[]>([]);
  const [facts, setFacts] = useState<CustomerFacts>(createInitialFacts());
  const [machineState, setMachineState] = useState<DialogMachineState>(createInitialDialogState());
  const [turnCount, setTurnCount] = useState(0);

  const [inputText, setInputText] = useState('');
  const [busyText, setBusyText] = useState<string | null>(null);
  const [providerNotice, setProviderNotice] = useState<string | null>(null);

  const [decision, setDecision] = useState<UnderwritingDecision | null>(null);
  const [savedCase, setSavedCase] = useState<UnderwritingCaseRecord | null>(null);
  const [rightTab, setRightTab] = useState<'confirm' | 'result'>('confirm');
  const [exportOpen, setExportOpen] = useState(false);

  const chatEndRef = useRef<HTMLDivElement | null>(null);
  const fileInputRef = useRef<HTMLInputElement | null>(null);

  useEffect(() => {
    chatEndRef.current?.scrollIntoView({ behavior: 'smooth' });
  }, [messages, busyText]);

  const startNewSession = async (product: ProductRecord) => {
    const newSessionId = makeId('SES');
    const initFacts = createInitialFacts();
    const initState = createInitialDialogState();
    const now = formatLocalDateTime();
    const greeting: MessageRecord = {
      id: makeId('MSG'),
      sessionId: newSessionId,
      role: 'assistant',
      content: buildOpeningGreeting(product.name),
      meta: { aiTag: true },
      createdAt: now,
    };

    setSelectedProduct(product);
    setSessionId(newSessionId);
    setFacts(initFacts);
    setMachineState(initState);
    setTurnCount(0);
    setMessages([greeting]);
    setDecision(null);
    setSavedCase(null);
    setRightTab('confirm');
    setProviderNotice(null);

    const sessionRec: SessionRecord = {
      id: newSessionId,
      productCode: product.code,
      productName: product.name,
      productType: product.productType,
      customerName: '匿名客户',
      customerPhone: '',
      status: 'collecting',
      turnCount: 0,
      facts: initFacts,
      state: initState,
      createdAt: now,
      updatedAt: now,
    };
    await repository.upsertSession(sessionRec);
    await repository.appendMessage(greeting);
  };

  const persistSessionProgress = async (
    product: ProductRecord,
    sid: string,
    nextFacts: CustomerFacts,
    nextState: DialogMachineState,
    nextTurn: number,
    status: SessionRecord['status']
  ) => {
    const now = formatLocalDateTime();
    await repository.upsertSession({
      id: sid,
      productCode: product.code,
      productName: product.name,
      productType: product.productType,
      customerName: nextFacts.customerName || '匿名客户',
      customerPhone: nextFacts.customerPhone || '',
      status,
      turnCount: nextTurn,
      facts: nextFacts,
      state: nextState,
      createdAt: now,
      updatedAt: now,
    });
  };

  const handleSendUserTurn = async (text: string, isTreeOptionClick = false) => {
    if (!selectedProduct || !text.trim() || busyText) return;
    const cleanText = text.trim();
    const now = formatLocalDateTime();

    const userMsg: MessageRecord = {
      id: makeId('MSG'),
      sessionId,
      role: 'user',
      content: cleanText,
      meta: {},
      createdAt: now,
    };
    setMessages((prev) => [...prev, userMsg]);
    setInputText('');
    setBusyText('正在解析健康信息并匹配追问路径…');
    await repository.appendMessage(userMsg);

    try {
      let nextFacts = facts;

      // 若当前正处于 13 种疾病精细追问树节点且用户点击了快捷选项（或回复内容恰好匹配选项）
      if (machineState.activeTreeDisease && isTreeOptionClick) {
        const diseaseKey = machineState.activeTreeDisease;
        const existingPath = nextFacts.treeAnswers[diseaseKey] || [];
        nextFacts = mergeCustomerFacts(nextFacts, {
          treeAnswers: {
            ...nextFacts.treeAnswers,
            [diseaseKey]: [...existingPath, cleanText],
          },
        });
        setProviderNotice('精细核保决策树确定性推进');
      } else {
        const extracted = await extractSlotsWithProvider({
          profile: activeChatProvider,
          offlineFallbackEnabled,
          userText: cleanText,
          currentFacts: facts,
          productName: selectedProduct.name,
          rules,
        });
        nextFacts = mergeCustomerFacts(facts, extracted.factsPatch);
        setProviderNotice(
          extracted.warning
            ? `${extracted.providerLabel}（${extracted.warning}）`
            : extracted.providerLabel
        );
      }

      const nextTurn = turnCount + 1;
      const action = computeNextDialogAction({
        productType: selectedProduct.productType,
        facts: nextFacts,
        state: machineState,
        turnCount: nextTurn,
        rules,
        diseaseTrees,
      });

      const assistantMsg: MessageRecord = {
        id: makeId('MSG'),
        sessionId,
        role: 'assistant',
        content: action.assistantPrompt,
        meta: {
          aiTag: true,
          quickOptions: action.quickOptions,
          activeDiseaseTree: action.activeDiseaseTree || undefined,
          activeTreeQuestion: action.activeTreeQuestion || undefined,
          showConfirmCard: action.showConfirmCard,
        },
        createdAt: formatLocalDateTime(),
      };

      setFacts(nextFacts);
      setMachineState(action.nextState);
      setTurnCount(nextTurn);
      setMessages((prev) => [...prev, assistantMsg]);
      if (action.showConfirmCard) {
        setRightTab('confirm');
      }

      await repository.appendMessage(assistantMsg);
      await persistSessionProgress(
        selectedProduct,
        sessionId,
        nextFacts,
        action.nextState,
        nextTurn,
        action.showConfirmCard ? 'confirming' : 'collecting'
      );
    } finally {
      setBusyText(null);
    }
  };

  const applyExamReportExtraction = async (params: {
    fileName: string;
    extractedText: string;
    pageImagesBase64: string[];
    pageCount: number;
    loadOfficialSample?: boolean;
  }) => {
    if (!selectedProduct) return;
    const now = formatLocalDateTime();
    const userMsg: MessageRecord = {
      id: makeId('MSG'),
      sessionId,
      role: 'user',
      content: `已上传体检报告：《${params.fileName}》（共 ${params.pageCount} 页）`,
      meta: { attachmentName: params.fileName },
      createdAt: now,
    };
    setMessages((prev) => [...prev, userMsg]);
    await repository.appendMessage(userMsg);

    const extracted = await extractExamReportWithProvider({
      profile: activeVisionProvider || activeChatProvider,
      offlineFallbackEnabled,
      fileName: params.fileName,
      extractedPdfText: params.extractedText,
      pageImagesBase64: params.pageImagesBase64,
      loadOfficialSample: params.loadOfficialSample,
    });

    const reportFacts = extracted.factsPatch;
    const nextFacts = mergeCustomerFacts(facts, reportFacts);
    const nextTurn = turnCount + 1;
    const action = computeNextDialogAction({
      productType: selectedProduct.productType,
      facts: nextFacts,
      state: machineState,
      turnCount: nextTurn,
      rules,
      diseaseTrees,
    });

    const highlightLines = [
      extracted.reviewNotice
        ? `体检报告《${params.fileName}》未能完整识别（${extracted.providerLabel}）：`
        : `已完成体检报告《${params.fileName}》解析（${extracted.providerLabel}）：`,
      (reportFacts.heightCm || reportFacts.weightKg) && nextFacts.heightCm && nextFacts.weightKg
        ? `· 体格指标：身高 ${nextFacts.heightCm}cm，体重 ${nextFacts.weightKg}kg，BMI ${nextFacts.bmi ?? '-'}`
        : null,
      reportFacts.systolicBp && reportFacts.diastolicBp
        ? `· 血压：${reportFacts.systolicBp}/${reportFacts.diastolicBp} mmHg`
        : null,
      reportFacts.rawAnomalies?.length
        ? `· 检出阳性异常：${reportFacts.rawAnomalies.join('、')}`
        : null,
      extracted.reviewNotice ? `· ${extracted.reviewNotice}` : null,
      '',
      action.assistantPrompt,
    ]
      .filter((l) => l !== null)
      .join('\n');

    const assistantMsg: MessageRecord = {
      id: makeId('MSG'),
      sessionId,
      role: 'assistant',
      content: highlightLines,
      meta: {
        aiTag: true,
        quickOptions: action.quickOptions,
        activeDiseaseTree: action.activeDiseaseTree || undefined,
        showConfirmCard: action.showConfirmCard,
      },
      createdAt: formatLocalDateTime(),
    };

    setFacts(nextFacts);
    setMachineState(action.nextState);
    setTurnCount(nextTurn);
    setProviderNotice(
      extracted.warning
        ? `${extracted.providerLabel}（${extracted.warning}）`
        : extracted.providerLabel
    );
    setMessages((prev) => [...prev, assistantMsg]);
    setRightTab('confirm');

    await repository.appendMessage(assistantMsg);
    await persistSessionProgress(
      selectedProduct,
      sessionId,
      nextFacts,
      action.nextState,
      nextTurn,
      action.showConfirmCard ? 'confirming' : 'collecting'
    );
  };

  const handleFileChange = async (file: File | undefined) => {
    if (!file || !selectedProduct || busyText) return;
    setBusyText(`正在解析体检文件《${file.name}》（提取文本层与高清页面图像）…`);
    try {
      const parsed = await parseUploadedExamFile(file);
      await applyExamReportExtraction(parsed);
    } catch (err) {
      const msg = err instanceof Error ? err.message : String(err);
      setProviderNotice(`文件解析失败：${msg}`);
    } finally {
      setBusyText(null);
      if (fileInputRef.current) fileInputRef.current.value = '';
    }
  };

  const handleLoadOfficialSample = async () => {
    if (!selectedProduct || busyText) return;
    setBusyText('正在载入官方爱康国宾《体检报告.pdf》结构化样本…');
    try {
      await applyExamReportExtraction({
        fileName: OFFICIAL_EXAM_REPORT_TRUTH.fileName,
        extractedText: '',
        pageImagesBase64: [],
        pageCount: 8,
        loadOfficialSample: true,
      });
    } finally {
      setBusyText(null);
    }
  };

  const handleConfirmEvaluate = async () => {
    if (!selectedProduct) return;
    const result = evaluateUnderwriting({
      productType: selectedProduct.productType,
      facts,
      rules,
      diseaseTrees,
    });

    const caseNo = `UW-${Date.now().toString().slice(-8)}`;
    const taskId = `TASK-${Math.floor(1000 + Math.random() * 9000)}`;
    const record = buildUnderwritingCaseRecord({
      caseNo,
      sessionId,
      taskId,
      product: selectedProduct,
      facts,
      decision: result,
    });

    const created = await repository.createCase(record);
    onCaseCreated(created);

    const summaryMsg: MessageRecord = {
      id: makeId('MSG'),
      sessionId,
      role: 'assistant',
      content: [
        `【预核保结论】${result.finalConclusion}${result.transferToHuman ? '（建议转人工复核）' : ''}`,
        result.extraRateInfo !== '-' ? `· 加费信息：${result.extraRateInfo}` : null,
        result.exclusionPartsText !== '-' ? `· 除外部位：${result.exclusionPartsText}` : null,
        result.deferMonthsInfo !== '-' ? `· 延期月数：${result.deferMonthsInfo}` : null,
        result.matchedRules.length > 0
          ? `· 命中依据：${result.matchedRules.map((r) => `[${r.ruleCode}] ${r.ruleName}`).join('；')}`
          : '· 命中依据：未触发加费/除外/延期/拒保限制规则',
        '',
        '详细医学科普、所需资料清单及咨询单导出请在右侧面板查看；案件已自动同步留痕至「核保工作台」。',
        result.disclaimer,
      ]
        .filter(Boolean)
        .join('\n'),
      meta: { aiTag: true, decisionSnapshot: result },
      createdAt: formatLocalDateTime(),
    };

    const doneState: DialogMachineState = { ...machineState, stage: 'completed' };
    setDecision(result);
    setSavedCase(created);
    setMachineState(doneState);
    setRightTab('result');
    setMessages((prev) => [...prev, summaryMsg]);

    await repository.appendMessage(summaryMsg);
    await persistSessionProgress(selectedProduct, sessionId, facts, doneState, turnCount, 'completed');
  };

  // ============================================================================
  // 视图 1：险种与产品选择页（参考官方原型 Slide 31）
  // ============================================================================
  if (!selectedProduct) {
    const visibleProducts = products.filter(
      (p) => p.enabled && (category === '全部' || p.productType === category)
    );

    return (
      <div className="max-w-6xl mx-auto px-6 py-8 space-y-6">
        <div className="flex flex-wrap items-end justify-between gap-4">
          <div>
            <h1 className="text-xl font-semibold text-slate-900 tracking-tight">
              选择险种产品，发起匿名智能预核保
            </h1>
            <p className="text-sm text-slate-500 mt-1">
              正式递单前摸清承保结论、加费/除外幅度与所需体检资料，不留正式核保案底
            </p>
          </div>
          <div className="flex items-center gap-1.5 bg-white p-1 rounded-lg border border-slate-200">
            {PRODUCT_CATEGORIES.map((cat) => (
              <button
                key={cat}
                type="button"
                onClick={() => setCategory(cat)}
                className={`px-3 py-1.5 rounded-md text-xs font-medium transition ${
                  category === cat
                    ? 'bg-[#0F4C81] text-white'
                    : 'text-slate-600 hover:bg-slate-100 hover:text-slate-900'
                }`}
              >
                {cat}
              </button>
            ))}
          </div>
        </div>

        <div className="grid grid-cols-1 md:grid-cols-2 lg:grid-cols-3 gap-4">
          {visibleProducts.map((product) => {
            const ruleCount = rules.filter(
              (r) => r.enabled && r.productType === product.productType
            ).length;
            return (
              <div
                key={product.id}
                className="bg-white rounded-xl border border-slate-200 p-5 flex flex-col justify-between hover:border-[#0F4C81]/50 transition"
              >
                <div>
                  <div className="flex items-center justify-between gap-2">
                    <span className="text-xs font-medium px-2 py-0.5 rounded bg-[#0F4C81]/10 text-[#0F4C81]">
                      {product.productType}
                    </span>
                    <span className="font-mono text-[11px] text-slate-400">{product.code}</span>
                  </div>
                  <h2 className="text-base font-semibold text-slate-900 mt-3">{product.name}</h2>
                  <p className="text-xs text-slate-600 mt-1.5 leading-relaxed">{product.summary}</p>

                  <div className="mt-4 pt-3 border-t border-slate-100 grid grid-cols-2 gap-2 text-xs text-slate-600 tabular-nums">
                    <div>
                      <span className="text-slate-400">投保年龄：</span>
                      {product.ageMin}–{product.ageMax} 岁
                    </div>
                    <div>
                      <span className="text-slate-400">职业要求：</span>
                      1–{product.occupationMax} 类
                    </div>
                    <div className="col-span-2">
                      <span className="text-slate-400">保障额度：</span>
                      {product.maxCoverage}
                    </div>
                  </div>
                </div>

                <div className="mt-5 flex items-center justify-between gap-2">
                  <span className="text-[11px] text-slate-400 tabular-nums">
                    已载入 {ruleCount} 条该险种规则
                  </span>
                  <button
                    type="button"
                    onClick={() => startNewSession(product)}
                    className="inline-flex items-center gap-1.5 px-3.5 py-2 rounded-lg text-xs font-medium bg-[#0F4C81] text-white hover:bg-[#0B3B66] transition"
                  >
                    开始预核保
                    <ArrowRight className="w-3.5 h-3.5" />
                  </button>
                </div>
              </div>
            );
          })}
        </div>
      </div>
    );
  }

  // ============================================================================
  // 视图 2：混合多轮智能问询 + 右侧实时确认卡与结论面板
  // ============================================================================
  const lastMsgId = messages[messages.length - 1]?.id;

  return (
    <div className="h-[calc(100vh-56px)] flex flex-col lg:flex-row overflow-hidden">
      {/* 左栏：智能对话主窗口 */}
      <section className="flex-1 min-w-0 flex flex-col bg-white border-r border-slate-200">
        {/* 会话顶栏 */}
        <div className="px-5 py-3 border-b border-slate-200 flex flex-wrap items-center justify-between gap-3 bg-[#F8FAFC]">
          <div className="flex items-center gap-3">
            <button
              type="button"
              onClick={() => setSelectedProduct(null)}
              className="inline-flex items-center gap-1 px-2.5 py-1.5 rounded-md text-xs text-slate-600 hover:bg-slate-200/70 hover:text-slate-900 transition"
            >
              <ArrowLeft className="w-3.5 h-3.5" />
              重选产品
            </button>
            <div className="h-4 w-px bg-slate-300" />
            <div>
              <div className="flex items-center gap-2">
                <span className="text-sm font-semibold text-slate-900">{selectedProduct.name}</span>
                <span className="text-[11px] font-mono text-slate-500">{selectedProduct.code}</span>
                <span className="text-[11px] px-1.5 py-0.5 rounded bg-[#0F4C81]/10 text-[#0F4C81] font-medium">
                  {selectedProduct.productType}
                </span>
              </div>
            </div>
          </div>

          <div className="flex items-center gap-3 text-xs text-slate-500 tabular-nums">
            <span>第 {turnCount} / {machineState.maxTurns} 轮</span>
            <button
              type="button"
              onClick={() => startNewSession(selectedProduct)}
              className="inline-flex items-center gap-1 px-2.5 py-1 rounded-md border border-slate-300 bg-white text-slate-700 hover:bg-slate-50 transition"
            >
              <RotateCcw className="w-3 h-3" />
              新会话
            </button>
          </div>
        </div>

        {/* 消息流 */}
        <div className="flex-1 overflow-y-auto px-5 py-5 space-y-4 bg-[#F6F8FA]">
          {messages.map((msg) => {
            const isUser = msg.role === 'user';
            const showOptions =
              !isUser &&
              msg.id === lastMsgId &&
              msg.meta.quickOptions &&
              msg.meta.quickOptions.length > 0 &&
              !busyText;

            return (
              <div
                key={msg.id}
                className={`flex flex-col ${isUser ? 'items-end' : 'items-start'}`}
              >
                <div
                  className={`max-w-[82%] rounded-xl px-4 py-3 text-sm leading-relaxed whitespace-pre-wrap ${
                    isUser
                      ? 'bg-[#0F4C81] text-white'
                      : 'bg-white border border-slate-200 text-slate-800'
                  }`}
                >
                  {msg.content}

                  {!isUser && msg.meta.aiTag && (
                    <div className="mt-2.5 pt-2 border-t border-slate-100 flex items-center gap-1.5 text-[11px] text-slate-400">
                      <Sparkles className="w-3 h-3 text-[#0F4C81]" />
                      <span>AI 生成·仅供参考</span>
                    </div>
                  )}
                </div>

                {/* 精细追问树 / 槽位快捷选项胶囊 */}
                {showOptions && (
                  <div className="mt-2 max-w-[82%] flex flex-wrap gap-2">
                    {msg.meta.quickOptions!.map((opt) => (
                      <button
                        key={opt}
                        type="button"
                        onClick={() =>
                          handleSendUserTurn(opt, Boolean(msg.meta.activeDiseaseTree))
                        }
                        className="px-3 py-1.5 rounded-lg text-xs font-medium bg-white border border-[#0F4C81]/40 text-[#0F4C81] hover:bg-[#0F4C81] hover:text-white transition text-left"
                      >
                        {opt}
                      </button>
                    ))}
                  </div>
                )}
              </div>
            );
          })}

          {busyText && (
            <div className="flex items-center gap-2 text-xs text-slate-500 px-2">
              <Loader2 className="w-3.5 h-3.5 animate-spin text-[#0F4C81]" />
              {busyText}
            </div>
          )}
          <div ref={chatEndRef} />
        </div>

        {/* 底部输入与体检报告上传区 */}
        <div className="p-4 bg-white border-t border-slate-200 space-y-2.5">
          <div className="flex flex-wrap items-center justify-between gap-2">
            <div className="flex flex-wrap items-center gap-2">
              <input
                ref={fileInputRef}
                type="file"
                accept=".pdf,image/png,image/jpeg,image/webp"
                className="hidden"
                onChange={(e) => handleFileChange(e.target.files?.[0])}
              />
              <button
                type="button"
                disabled={Boolean(busyText)}
                onClick={() => fileInputRef.current?.click()}
                className="inline-flex items-center gap-1.5 px-3 py-1.5 rounded-lg text-xs font-medium border border-slate-300 bg-white text-slate-700 hover:bg-slate-50 disabled:opacity-50 transition"
              >
                <FileUp className="w-3.5 h-3.5 text-[#0F4C81]" />
                上传体检报告（PDF / 图片）
              </button>
              {offlineFallbackEnabled && (
                <button
                  type="button"
                  disabled={Boolean(busyText)}
                  onClick={handleLoadOfficialSample}
                  className="inline-flex items-center gap-1.5 px-3 py-1.5 rounded-lg text-xs font-medium border border-teal-200 bg-teal-50/70 text-teal-800 hover:bg-teal-100/70 disabled:opacity-50 transition"
                >
                  <FileCheck2 className="w-3.5 h-3.5" />
                  载入官方体检样本（爱康国宾）
                </button>
              )}
            </div>
            {providerNotice && (
              <span className="text-[11px] text-slate-400 truncate max-w-xs" title={providerNotice}>
                引擎状态：{providerNotice}
              </span>
            )}
          </div>

          <div className="flex gap-2">
            <textarea
              rows={2}
              value={inputText}
              onChange={(e) => setInputText(e.target.value)}
              onKeyDown={(e) => {
                if (e.key === 'Enter' && !e.shiftKey) {
                  e.preventDefault();
                  handleSendUserTurn(inputText);
                }
              }}
              placeholder="输入年龄、性别、身高体重、职业、烟酒史及既往病史（如：35岁男，2类职业，轻度脂肪肝，不抽烟不喝酒）…"
              className="flex-1 resize-none rounded-lg border border-slate-300 px-3 py-2 text-sm focus:outline-none focus:border-[#0F4C81] focus:ring-2 focus:ring-[#0F4C81]/15"
            />
            <button
              type="button"
              disabled={!inputText.trim() || Boolean(busyText)}
              onClick={() => handleSendUserTurn(inputText)}
              className="px-4 rounded-lg bg-[#0F4C81] text-white text-sm font-medium hover:bg-[#0B3B66] disabled:opacity-40 inline-flex items-center gap-1.5 transition"
            >
              <Send className="w-4 h-4" />
              发送
            </button>
          </div>
        </div>
      </section>

      {/* 右栏：核保要素确认卡 / 预核保结果与业务增值卡片 */}
      <aside className="w-full lg:w-[460px] xl:w-[500px] bg-[#F6F8FA] flex flex-col overflow-hidden">
        <div className="px-4 py-2.5 bg-white border-b border-slate-200 flex items-center justify-between">
          <div className="flex items-center gap-1 bg-slate-100 p-0.5 rounded-lg">
            <button
              type="button"
              onClick={() => setRightTab('confirm')}
              className={`px-3 py-1 rounded-md text-xs font-medium transition ${
                rightTab === 'confirm'
                  ? 'bg-white text-[#0F4C81]'
                  : 'text-slate-600 hover:text-slate-900'
              }`}
            >
              要素确认卡片
            </button>
            <button
              type="button"
              disabled={!decision}
              onClick={() => setRightTab('result')}
              className={`px-3 py-1 rounded-md text-xs font-medium transition disabled:opacity-40 ${
                rightTab === 'result'
                  ? 'bg-white text-[#0F4C81]'
                  : 'text-slate-600 hover:text-slate-900'
              }`}
            >
              预核保结论与科普
            </button>
          </div>
          <span className="inline-flex items-center gap-1 text-[11px] text-slate-500">
            <Shield className="w-3.5 h-3.5 text-teal-600" />
            本地规则引擎裁决
          </span>
        </div>

        <div className="flex-1 overflow-y-auto p-4">
          {rightTab === 'result' && decision ? (
            <DecisionResultPanel
              decision={decision}
              savedCase={savedCase}
              onOpenExport={() => setExportOpen(true)}
              onBackToEdit={() => setRightTab('confirm')}
              onJumpToAdminCases={onJumpToAdminCases}
            />
          ) : (
            <FactsConfirmationCard
              facts={facts}
              readyHighlight={machineState.stage === 'ready_to_confirm'}
              onChange={setFacts}
              onConfirmEvaluate={handleConfirmEvaluate}
            />
          )}
        </div>
      </aside>

      {decision && (
        <ConsultationExportModal
          open={exportOpen}
          onClose={() => setExportOpen(false)}
          product={selectedProduct}
          facts={facts}
          decision={decision}
          salesCard={salesCard}
          onSaveSalesCard={onSaveSalesCard}
        />
      )}
    </div>
  );
}
