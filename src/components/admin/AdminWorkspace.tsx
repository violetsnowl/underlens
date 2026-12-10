import { useState } from 'react';
import {
  ClipboardCheck,
  LayoutDashboard,
  Package,
  Scale,
} from 'lucide-react';
import type {
  DiseaseTreeRecord,
  ProductRecord,
  RuleRecord,
  UnderwritingCaseRecord,
} from '@/core/types';
import { AdminOverview } from './AdminOverview';
import { CaseReviewView } from './CaseReviewView';
import { ProductManagerView } from './ProductManagerView';
import { RuleLibraryView } from './RuleLibraryView';

export type AdminTabKey = 'overview' | 'rules' | 'products' | 'cases';

interface AdminWorkspaceProps {
  initialTab?: AdminTabKey;
  rules: RuleRecord[];
  products: ProductRecord[];
  diseaseTrees: DiseaseTreeRecord[];
  cases: UnderwritingCaseRecord[];
  onSaveRule: (rule: RuleRecord) => Promise<void>;
  onToggleRule: (ruleCode: string, enabled: boolean) => Promise<void>;
  onDeleteRule: (ruleCode: string) => Promise<void>;
  onImportRulesMerge: (rules: RuleRecord[]) => Promise<void>;
  onReplaceAllRules: (rules: RuleRecord[]) => Promise<void>;
  onResetRulesSeed: () => Promise<void>;
  onSaveProduct: (product: ProductRecord) => Promise<void>;
  onDeleteProduct: (id: string) => Promise<void>;
  onUpdateCaseReview: (params: {
    caseId: number;
    reviewStatus: string;
    finalConclusion: string;
    reviewerName: string;
    reviewNote: string;
    workOrderNo: string;
    transferToHuman: boolean;
  }) => Promise<void>;
  onDeleteCase: (caseId: number) => Promise<void>;
}

const NAV_ITEMS: Array<{
  key: AdminTabKey;
  label: string;
  icon: typeof LayoutDashboard;
}> = [
  { key: 'overview', label: '概览', icon: LayoutDashboard },
  { key: 'rules', label: '规则库', icon: Scale },
  { key: 'products', label: '产品管理', icon: Package },
  { key: 'cases', label: '核保结论管理', icon: ClipboardCheck },
];

export function AdminWorkspace(props: AdminWorkspaceProps) {
  const [tab, setTab] = useState<AdminTabKey>(props.initialTab || 'overview');
  const [jumpCaseNo, setJumpCaseNo] = useState<string | null>(null);

  const pendingCount = props.cases.filter((c) => c.reviewStatus === '待复核').length;

  const handleInspectCase = (caseNo: string) => {
    setJumpCaseNo(caseNo);
    setTab('cases');
  };

  return (
    <div className="min-h-[calc(100vh-56px)] flex">
      {/* 左侧 4 栏核保后台导航（对齐 Slide 32 / 34） */}
      <aside className="w-52 shrink-0 bg-white border-r border-slate-200 p-3 flex flex-col justify-between no-print">
        <nav className="space-y-1">
          {NAV_ITEMS.map((item) => {
            const Icon = item.icon;
            const active = tab === item.key;
            return (
              <button
                key={item.key}
                type="button"
                onClick={() => setTab(item.key)}
                className={`w-full flex items-center justify-between px-3 py-2 rounded-lg text-xs font-medium transition ${
                  active
                    ? 'bg-[#0F4C81]/10 text-[#0F4C81]'
                    : 'text-slate-600 hover:bg-slate-100 hover:text-slate-900'
                }`}
              >
                <span className="inline-flex items-center gap-2">
                  <Icon className="w-4 h-4" />
                  {item.label}
                </span>
                {item.key === 'cases' && pendingCount > 0 && (
                  <span className="px-1.5 py-0.2 rounded bg-amber-100 text-amber-800 text-[10px] tabular-nums">
                    {pendingCount}
                  </span>
                )}
                {item.key === 'rules' && (
                  <span className="text-[10px] text-slate-400 tabular-nums">
                    {props.rules.length}
                  </span>
                )}
              </button>
            );
          })}
        </nav>

        <div className="pt-3 border-t border-slate-100 px-2 text-[11px] text-slate-400 space-y-0.5">
          <div>角色：核保师 / 核保员</div>
          <div>引擎：本地确定性裁决</div>
        </div>
      </aside>

      {/* 右侧主业务区 */}
      <div className="flex-1 min-w-0 p-6 overflow-y-auto">
        {tab === 'overview' && (
          <AdminOverview
            rules={props.rules}
            products={props.products}
            diseaseTrees={props.diseaseTrees}
            cases={props.cases}
            onNavigateTab={setTab}
            onInspectCase={handleInspectCase}
          />
        )}

        {tab === 'rules' && (
          <RuleLibraryView
            rules={props.rules}
            onSaveRule={props.onSaveRule}
            onToggleRule={props.onToggleRule}
            onDeleteRule={props.onDeleteRule}
            onImportMerge={props.onImportRulesMerge}
            onReplaceAll={props.onReplaceAllRules}
            onResetSeed={props.onResetRulesSeed}
          />
        )}

        {tab === 'products' && (
          <ProductManagerView
            products={props.products}
            rules={props.rules}
            onSaveProduct={props.onSaveProduct}
            onDeleteProduct={props.onDeleteProduct}
          />
        )}

        {tab === 'cases' && (
          <CaseReviewView
            cases={props.cases}
            initialSelectedCaseNo={jumpCaseNo}
            onClearInitialCase={() => setJumpCaseNo(null)}
            onUpdateReview={props.onUpdateCaseReview}
            onDeleteCase={props.onDeleteCase}
          />
        )}
      </div>
    </div>
  );
}
