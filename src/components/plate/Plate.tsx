import { useEffect, useMemo, useRef } from 'react';
import type { PlatePalette } from './palettes';
import { deriveBlank, loadPlateGlyphs, PlateEngine, type PlateHole } from './plateEngine';

interface PlateProps {
  palette: PlatePalette;
  /** 藏在图里的字；不传则是一片没有答案的色点 */
  glyph?: string | null;
  /** 从圆心向外已上色的比例，0 到 1 */
  reveal?: number;
  hole?: PlateHole | null;
  /** 指针经过时是否像透镜一样放大 */
  lens?: boolean;
  /** 圆点粗细的倍数，小图用 2 以上 */
  grain?: number;
  /** 最低像素倍率，要打印的图用 3 以上 */
  minRatio?: number;
  label: string;
}

const prefersReducedMotion = () => window.matchMedia('(prefers-reduced-motion: reduce)').matches;

/** 铺满父容器（须为正方形）的点阵图 */
export function Plate({
  palette,
  glyph = null,
  reveal = 1,
  hole = null,
  lens = false,
  grain = 1,
  minRatio = 1,
  label,
}: PlateProps) {
  const canvasRef = useRef<HTMLCanvasElement | null>(null);
  const engineRef = useRef<PlateEngine | null>(null);
  const blank = useMemo(() => deriveBlank(palette.ground), [palette.ground]);

  useEffect(() => {
    const canvas = canvasRef.current!;
    const engine = new PlateEngine(canvas);
    engineRef.current = engine;
    engine.resize(canvas.offsetWidth, minRatio);
    const observer = new ResizeObserver(() => engine.resize(canvas.offsetWidth, minRatio));
    observer.observe(canvas);
    return () => {
      observer.disconnect();
      engine.destroy();
      engineRef.current = null;
    };
  }, [minRatio]);

  useEffect(() => {
    let stale = false;
    const apply = () => {
      if (stale || !engineRef.current) return;
      engineRef.current.setScene(
        { glyph, field: palette.field, figure: palette.figure, blank, reveal, hole, grain },
        !prefersReducedMotion()
      );
    };
    if (glyph) void loadPlateGlyphs(glyph).then(apply);
    else apply();
    return () => {
      stale = true;
    };
  }, [glyph, palette, blank, reveal, hole, grain]);

  useEffect(() => {
    if (!lens || prefersReducedMotion()) return;
    const handleMove = (e: PointerEvent) => {
      const canvas = canvasRef.current;
      if (!canvas) return;
      const box = canvas.getBoundingClientRect();
      const x = ((e.clientX - box.left) / box.width) * 2 - 1;
      const y = ((e.clientY - box.top) / box.height) * 2 - 1;
      engineRef.current?.setPointer(Math.hypot(x, y) < 1.06 ? { x, y } : null);
    };
    const handleLeave = () => engineRef.current?.setPointer(null);
    window.addEventListener('pointermove', handleMove, { passive: true });
    document.documentElement.addEventListener('pointerleave', handleLeave);
    return () => {
      window.removeEventListener('pointermove', handleMove);
      document.documentElement.removeEventListener('pointerleave', handleLeave);
      engineRef.current?.setPointer(null);
    };
  }, [lens]);

  return <canvas ref={canvasRef} role="img" aria-label={label} className="block h-full w-full" />;
}
