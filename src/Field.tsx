import { useEffect, useRef } from "react";
import "./field.css";

export function Field() {
  const surface = useRef<HTMLCanvasElement>(null);
  useEffect(() => {
    const canvas = surface.current;
    const ctx = canvas?.getContext("2d");
    if (!canvas || !ctx) return;
    function visibility() {
      if (canvas)
        canvas.hidden = import.meta.env.MODE !== "visual-qa" && document.hidden;
    }
    const paint = () => {
      const scale = Math.min(window.devicePixelRatio, 2);
      const w = (canvas.width = Math.round(canvas.clientWidth * scale));
      const h = (canvas.height = Math.round(canvas.clientHeight * scale));
      const pitch = Math.max(5, (window.innerWidth * 9.35) / 2026) * scale;
      ctx.fillStyle = "white";
      for (let y = pitch / 2; y < h; y += pitch) {
        for (let x = pitch / 2; x < w; x += pitch) {
          const falloff = Math.max(
            0,
            1 - Math.hypot((x / w - 0.24) / 0.76, (y / h - 0.52) / 0.54),
          );
          if (!falloff) continue;
          const noise = Math.sin(x * 12.99 + y * 78.233) * 43758.5453;
          ctx.globalAlpha =
            falloff * (0.07 + 0.14 * (noise - Math.floor(noise)));
          ctx.beginPath();
          ctx.arc(x, y, 0.62 * scale, 0, Math.PI * 2);
          ctx.fill();
        }
      }
    };
    const observer = new ResizeObserver(paint);
    observer.observe(canvas);
    document.addEventListener("visibilitychange", visibility);
    visibility();
    return () => {
      observer.disconnect();
      document.removeEventListener("visibilitychange", visibility);
    };
  }, []);
  return (
    <div className="field" aria-hidden="true">
      <canvas ref={surface} />
      <div />
    </div>
  );
}
