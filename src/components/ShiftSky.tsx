import { useEffect, useRef } from "react";
import type { ShiftType } from "../lib/duty";

const skies = {
  early: ["#88b6e8", "#ffd8bb", "#ffad6f", "#dc8470", "#986276", "#504870", "#28294d"],
  night: ["#11163c", "#555cb0", "#c39dd3", "#796ab1", "#494987", "#232e65", "#111938"],
  late: ["#807dd1", "#f49b9b", "#ffb16d", "#cc6c78", "#833f6b", "#492855", "#241c40"],
  off: ["#7db8d1", "#cceadf", "#ffe8ae", "#81b2a1", "#508785", "#275366", "#152f44"]
};

// A deterministic skyline that adapts to the calendar preview and next-duty tile.
function paint(canvas: HTMLCanvasElement, type: ShiftType) {
  const ctx = canvas.getContext("2d");
  if (!ctx) return;
  const width = canvas.clientWidth;
  const height = canvas.clientHeight;
  if (!width || !height) return;
  const scale = Math.min(2, window.devicePixelRatio);
  canvas.width = width * scale;
  canvas.height = height * scale;
  ctx.scale(scale, scale);
  let seed = 138;
  const random = () => {
    seed = (seed * 16807) % 2147483647;
    return seed / 2147483647;
  };
  const palette = type === "early" || type === "night" || type === "late" ? skies[type] : skies.off;
  const night = type === "night";
  const horizon = 0.62;
  const sky = ctx.createLinearGradient(0, 0, 0, height * horizon);
  sky.addColorStop(0, palette[0]);
  sky.addColorStop(0.8, palette[1]);
  sky.addColorStop(1, palette[2]);
  ctx.fillStyle = sky;
  ctx.fillRect(0, 0, width, height);

  if (night) {
    for (let i = 0; i < width * height / 950; i++) {
      ctx.fillStyle = `rgba(255,255,255,${random() * 0.85})`;
      ctx.beginPath();
      ctx.arc(width * random(), height * random() * horizon, 0.3 + random(), 0, Math.PI * 2);
      ctx.fill();
    }
  }

  const x = width * 0.81;
  const y = height * 0.35;
  const radius = Math.min(width, height) * 0.115;
  const halo = ctx.createRadialGradient(x, y, radius, x, y, radius * 4.6);
  halo.addColorStop(0, night ? "#d6daff33" : "#fff6a999");
  halo.addColorStop(1, "#ffecaf00");
  ctx.fillStyle = halo;
  ctx.fillRect(0, 0, width, height);
  ctx.fillStyle = "#fffce3";
  ctx.beginPath();
  if (night) {
    ctx.arc(x, y, radius, -0.25, Math.PI * 1.35);
    ctx.bezierCurveTo(x - radius * 0.68, y + radius * 0.03, x + radius * 0.5, y + radius * 0.55, x + radius, y - radius * 0.25);
  } else {
    ctx.arc(x, y, radius, 0, Math.PI * 2);
  }
  ctx.fill();

  for (let layer = 0; layer < 4; layer++) {
    ctx.beginPath();
    ctx.moveTo(0, height);
    let noise = 0;
    for (let px = 0; px <= width; px++) {
      const t = px / width;
      noise = noise * 0.925 + (random() - 0.5) * 0.006;
      const slope = (layer % 2 ? t - 0.5 : 0.5 - t) * 0.17;
      const wave = Math.sin(9 * t + layer * 2.9) * 0.042 + Math.cos(27 * t + layer) * 0.012;
      const ridge = horizon - 0.04 + layer * 0.096 + slope + wave + noise;
      ctx.lineTo(px, ridge * height);
    }
    ctx.lineTo(width, height);
    ctx.fillStyle = palette[layer + 3];
    ctx.fill();
  }
  const pixels = ctx.getImageData(0, 0, canvas.width, canvas.height);
  for (let i = 0; i < pixels.data.length; i += 4) {
    const grain = (random() - 0.5) * 17;
    pixels.data[i] += grain;
    pixels.data[i + 1] += grain;
    pixels.data[i + 2] += grain;
  }
  ctx.putImageData(pixels, 0, 0);
}

export function ShiftSky({ type }: { type: ShiftType }) {
  const ref = useRef<HTMLCanvasElement>(null);
  useEffect(() => {
    const canvas = ref.current!;
    const observer = new ResizeObserver(() => paint(canvas, type));
    observer.observe(canvas);
    return () => observer.disconnect();
  }, [type]);
  return <canvas className="shift-sky" ref={ref} aria-hidden="true" />;
}
