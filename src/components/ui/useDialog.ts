import { useEffect, useRef, type RefObject } from 'react';

/** 多张纸叠在一起时，Esc 只收走最上面那张 */
const openDialogs: symbol[] = [];

/** 浮层的共用行为：打开时接过焦点，Esc 关闭，收起后把焦点还回去 */
export function useDialog(onClose: () => void): RefObject<HTMLDivElement | null> {
  const panelRef = useRef<HTMLDivElement | null>(null);
  const closeRef = useRef(onClose);
  closeRef.current = onClose;

  useEffect(() => {
    const id = Symbol('dialog');
    const before = document.activeElement as HTMLElement | null;
    openDialogs.push(id);
    panelRef.current?.focus({ preventScroll: true });
    const handleKey = (e: KeyboardEvent) => {
      if (e.key === 'Escape' && openDialogs[openDialogs.length - 1] === id) closeRef.current();
    };
    window.addEventListener('keydown', handleKey);
    return () => {
      window.removeEventListener('keydown', handleKey);
      openDialogs.splice(openDialogs.indexOf(id), 1);
      before?.focus?.({ preventScroll: true });
    };
  }, []);

  return panelRef;
}
