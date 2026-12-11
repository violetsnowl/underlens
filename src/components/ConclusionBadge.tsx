import type { ConclusionType } from '@/core/types';
import { getConclusionPlate } from './plate/palettes';

/** 结论标记：一颗该结论专属颜色的点，加结论原文。颜色只是辅助，文字始终在 */
export function ConclusionBadge({
  conclusion,
  size = 'sm',
}: {
  conclusion: ConclusionType | string;
  size?: 'sm' | 'lg';
}) {
  return (
    <span
      className={`inline-flex items-center whitespace-nowrap font-medium ${
        size === 'lg' ? 'gap-2.5 text-sub' : 'gap-2 text-body'
      }`}
    >
      <span
        className={`shrink-0 rounded-full ${size === 'lg' ? 'size-3.5' : 'size-2.75'}`}
        style={{ backgroundColor: getConclusionPlate(conclusion).dot }}
      />
      {conclusion}
    </span>
  );
}
