import type { ConclusionType } from '@/core/types';

interface BadgeStyle {
  bg: string;
  text: string;
  border: string;
  dot: string;
}

const CONCLUSION_STYLES: Record<string, BadgeStyle> = {
  标准体承保: {
    bg: 'bg-emerald-50',
    text: 'text-emerald-800',
    border: 'border-emerald-200',
    dot: 'bg-emerald-500',
  },
  加费承保: {
    bg: 'bg-amber-50',
    text: 'text-amber-800',
    border: 'border-amber-200',
    dot: 'bg-amber-500',
  },
  除外责任: {
    bg: 'bg-sky-50',
    text: 'text-sky-800',
    border: 'border-sky-200',
    dot: 'bg-sky-500',
  },
  延期承保: {
    bg: 'bg-orange-50',
    text: 'text-orange-800',
    border: 'border-orange-200',
    dot: 'bg-orange-500',
  },
  拒保: {
    bg: 'bg-rose-50',
    text: 'text-rose-800',
    border: 'border-rose-200',
    dot: 'bg-rose-500',
  },
  转人工: {
    bg: 'bg-indigo-50',
    text: 'text-indigo-800',
    border: 'border-indigo-200',
    dot: 'bg-indigo-500',
  },
};

export function ConclusionBadge({
  conclusion,
  size = 'sm',
}: {
  conclusion: ConclusionType | string;
  size?: 'sm' | 'lg';
}) {
  const style = CONCLUSION_STYLES[conclusion] || CONCLUSION_STYLES['转人工'];
  return (
    <span
      className={`inline-flex items-center gap-1.5 font-medium border rounded-md whitespace-nowrap ${
        style.bg
      } ${style.text} ${style.border} ${
        size === 'lg' ? 'px-3 py-1 text-sm' : 'px-2 py-0.5 text-xs'
      }`}
    >
      <span className={`w-1.5 h-1.5 rounded-full ${style.dot}`} />
      {conclusion}
    </span>
  );
}
