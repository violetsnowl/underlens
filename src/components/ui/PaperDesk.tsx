import type { ReactNode } from 'react';
import { createPortal } from 'react-dom';
import { useDialog } from './useDialog';

interface PaperDeskProps {
  /** 桌面底色 */
  ground: string;
  title: string;
  note: string;
  closeText: string;
  onClose: () => void;
  /** 左侧的选项与操作 */
  controls: ReactNode;
  /** 桌上的那张纸，须自带 print-report-sheet 类以便单独打印 */
  children: ReactNode;
}

/** 打印前的整屏预览：左边决定要什么，右边就是成稿 */
export function PaperDesk({
  ground,
  title,
  note,
  closeText,
  onClose,
  controls,
  children,
}: PaperDeskProps) {
  const panelRef = useDialog(onClose);

  return createPortal(
    <div
      ref={panelRef}
      role="dialog"
      aria-modal="true"
      aria-label={title}
      tabIndex={-1}
      className="paperdesk"
      style={{ backgroundColor: ground }}
    >
      <div className="paperdesk-side">
        <button type="button" onClick={onClose} className="link self-start">
          {closeText}
        </button>
        <h2 className="t-title mt-[5vh]">{title}</h2>
        <p className="mt-3 max-w-[20em]">{note}</p>
        {controls}
      </div>
      <div className="paperdesk-top">{children}</div>
    </div>,
    document.body
  );
}
