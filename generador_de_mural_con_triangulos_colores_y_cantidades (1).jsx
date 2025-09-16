import React, { useMemo, useRef, useState, useEffect } from "react";

function Triangle({ points, fill, variation }: { points: string; fill: string; variation: number }) {
  const hsl = hexToHsl(fill);
  const hueShift = (hsl.h + variation * 15) % 360;
  const lightnessShift = Math.min(100, Math.max(0, hsl.l + variation * 8 - 4));
  const newFill = `hsl(${hueShift}, ${hsl.s}%, ${lightnessShift}%)`;
  const opacity = 0.9 + variation * 0.1;

  return (
    <polygon
      points={points}
      fill={newFill}
      fillOpacity={opacity}
      stroke="#00000020"
      strokeWidth={0.6}
      shapeRendering="geometricPrecision"
      style={{ filter: "url(#plasticRealistic)" }}
    />
  );
}

function hexToHsl(H: string) {
  let r = 0, g = 0, b = 0;
  if (H.length === 4) {
    r = parseInt(H[1] + H[1], 16);
    g = parseInt(H[2] + H[2], 16);
    b = parseInt(H[3] + H[3], 16);
  } else if (H.length === 7) {
    r = parseInt(H[1] + H[2], 16);
    g = parseInt(H[3] + H[4], 16);
    b = parseInt(H[5] + H[6], 16);
  }
  r /= 255; g /= 255; b /= 255;
  const max = Math.max(r, g, b), min = Math.min(r, g, b);
  let h = 0, s = 0, l = (max + min) / 2;
  if (max !== min) {
    const d = max - min;
    s = l > 0.5 ? d / (2 - max - min) : d / (max + min);
    switch (max) {
      case r: h = (g - b) / d + (g < b ? 6 : 0); break;
      case g: h = (b - r) / d + 2; break;
      case b: h = (r - g) / d + 4; break;
    }
    h /= 6;
  }
  return { h: h * 360, s: s * 100, l: l * 100 };
}

export default function TriangleMuralDesigner() {
  const [total, setTotal] = useState(120);
  const [triSize, setTriSize] = useState(40);
  const [gap, setGap] = useState(4);
  const [seed, setSeed] = useState(12345);
  const [colors, setColors] = useState<{ hex: string; count: number }[]>([
    { hex: "#1E88E5", count: 40 },
    { hex: "#E53935", count: 30 },
    { hex: "#FB8C00", count: 30 },
    { hex: "#43A047", count: 20 },
  ]);
  const [bg, setBg] = useState("#ffffff");
  const containerRef = useRef<HTMLDivElement>(null);
  const svgRef = useRef<SVGSVGElement>(null);
  const [dims, setDims] = useState({ w: 900, h: 600 });

  useEffect(() => {
    const ro = new ResizeObserver(() => {
      if (containerRef.current) {
        const rect = containerRef.current.getBoundingClientRect();
        setDims({ w: Math.max(320, rect.width), h: Math.max(300, rect.height) });
      }
    });
    if (containerRef.current) ro.observe(containerRef.current);
    return () => ro.disconnect();
  }, []);

  function makeRng(seed: number) {
    let s = seed >>> 0;
    return () => (s = (s * 1664525 + 1013904223) >>> 0) / 2 ** 32;
  }

  function shuffleInPlace<T>(arr: T[], rnd = Math.random) {
    for (let i = arr.length - 1; i > 0; i--) {
      const j = Math.floor(rnd() * (i + 1));
      [arr[i], arr[j]] = [arr[j], arr[i]];
    }
    return arr;
  }

  function interleaveBits(n: number) {
    n = (n | (n << 8)) & 0x00ff00ff;
    n = (n | (n << 4)) & 0x0f0f0f0f;
    n = (n | (n << 2)) & 0x33333333;
    n = (n | (n << 1)) & 0x55555555;
    return n;
  }

  function morton(x: number, y: number) {
    return interleaveBits(x) | (interleaveBits(y) << 1);
  }

  function softenAdjacencies(colors: string[], cols: number) {
    const n = colors.length;
    for (let i = 0; i < n; i++) {
      const left = i % cols !== 0 ? colors[i - 1] : null;
      const up = i - cols >= 0 ? colors[i - cols] : null;
      if ((left && colors[i] === left) || (up && colors[i] === up)) {
        for (let j = i + 1; j < n; j++) {
          const leftJ = j % cols !== 0 ? colors[j - 1] : null;
          const upJ = j - cols >= 0 ? colors[j - cols] : null;
          const c = colors[j];
          if (c !== left && c !== up && (leftJ === null || c !== leftJ) && (upJ === null || c !== upJ)) {
            [colors[i], colors[j]] = [colors[j], colors[i]];
            break;
          }
        }
      }
    }
    return colors;
  }

  function makeColorList(specs: { hex: string; count: number }[], capacity: number, rnd = Math.random) {
    const expanded: string[] = [];
    specs.forEach((s) => {
      for (let i = 0; i < Math.max(0, Math.floor(s.count)); i++) expanded.push(s.hex);
    });
    if (expanded.length < capacity) {
      const pool = specs.map((s) => s.hex).filter(Boolean);
      if (pool.length === 0) pool.push("#999999");
      for (let i = expanded.length; i < capacity; i++) {
        expanded.push(pool[Math.floor(rnd() * pool.length)]);
      }
    } else if (expanded.length > capacity) {
      shuffleInPlace(expanded, rnd);
      expanded.length = capacity;
    }
    return expanded;
  }

  function trianglePoints(cx: number, cy: number, size: number, up: boolean) {
    const h = (Math.sqrt(3) / 2) * size;
    if (up) {
      return [
        [cx, cy - (2 / 3) * h],
        [cx - size / 2, cy + (1 / 3) * h],
        [cx + size / 2, cy + (1 / 3) * h],
      ];
    }
    return [
      [cx, cy + (2 / 3) * h],
      [cx - size / 2, cy - (1 / 3) * h],
      [cx + size / 2, cy - (1 / 3) * h],
    ];
  }

  function makeTriGrid(width: number, height: number, size: number, gap: number) {
    const h = (Math.sqrt(3) / 2) * size;
    const stepX = size / 2 + gap / 2;
    const stepY = h + gap;
    const cols = Math.max(1, Math.floor((width - gap) / stepX) - 1);
    const rows = Math.max(1, Math.floor((height - gap) / stepY));
    const cells: { cx: number; cy: number; up: boolean; ix: number; iy: number }[] = [];
    for (let iy = 0; iy < rows; iy++) {
      for (let ix = 0; ix < cols; ix++) {
        const cx = gap + size / 2 + ix * stepX;
        const cy = gap + h + iy * stepY;
        const up = (ix + iy) % 2 === 0;
        cells.push({ cx, cy, up, ix, iy });
      }
    }
    return { cells, rows, cols, capacity: cells.length };
  }

  const { cells, rows, cols, capacity } = useMemo(
    () => makeTriGrid(dims.w, dims.h, triSize, gap),
    [dims.w, dims.h, triSize, gap]
  );

  const prepared = useMemo(() => {
    const rng = makeRng(seed);
    const target = Math.min(total, capacity);
    let expanded = makeColorList(colors, target, rng);
    const indices = cells.slice(0, target).map((c, i) => ({ i, k: morton(c.ix, c.iy) }));
    indices.sort((a, b) => a.k - b.k);
    const order = indices.map((o) => o.i);
    shuffleInPlace(expanded, rng);
    const placed: string[] = Array(target);
    for (let j = 0; j < target; j++) placed[order[j]] = expanded[j];
    softenAdjacencies(placed, cols);
    return { placed, target };
  }, [colors, total, capacity, cells, cols, seed]);

  const addColor = () => setColors((c) => [...c, { hex: "#888888", count: 10 }]);
  const removeColor = (idx: number) => setColors((c) => c.filter((_, i) => i !== idx));
  const updateColor = (idx: number, patch: Partial<{ hex: string; count: number }>) => setColors((c) => c.map((row, i) => (i === idx ? { ...row, ...patch } : row)));

  return (
    <div className="w-full min-h-[85vh] grid grid-cols-1 xl:grid-cols-[360px,1fr] gap-6 p-4">
      <div className="space-y-4">
        <h1 className="text-2xl font-bold">Generador de Mural con Triángulos</h1>
        <div className="p-4 rounded-2xl shadow bg-white space-y-3">
          <label className="block text-sm font-medium">Triángulos totales (máx. {capacity})</label>
          <input type="number" min={1} max={capacity} value={total} onChange={(e) => setTotal(Math.max(1, Math.min(capacity, parseInt(e.target.value || "1", 10))))} className="w-full border rounded-xl px-3 py-2" />
          <label className="block text-sm font-medium">Tamaño de triángulo</label>
          <input type="range" min={16} max={120} value={triSize} onChange={(e) => setTriSize(parseInt(e.target.value, 10))} className="w-full" />
          <label className="block text-sm font-medium">Separación (gap)</label>
          <input type="range" min={0} max={20} value={gap} onChange={(e) => setGap(parseInt(e.target.value, 10))} className="w-full" />
          <label className="block text-sm font-medium">Semilla</label>
          <input type="number" value={seed} onChange={(e) => setSeed(parseInt(e.target.value || "0", 10) || 0)} className="w-full border rounded-xl px-3 py-2" />
          <label className="block text-sm font-medium">Color de fondo</label>
          <input type="color" value={bg} onChange={(e) => setBg(e.target.value)} />
        </div>
        <div className="p-4 rounded-2xl shadow bg-white">
          <div className="flex justify-between items-center mb-3">
            <h2 className="font-semibold">Paleta de colores</h2>
            <button onClick={addColor} className="rounded-xl px-3 py-2 bg-gray-100 hover:bg-gray-200">+ Agregar</button>
          </div>
          {colors.map((row, idx) => (
            <div key={idx} className="grid grid-cols-[auto,1fr,1fr,auto] items-center gap-2 mb-2">
              <input type="color" value={row.hex} onChange={(e) => updateColor(idx, { hex: e.target.value })} />
              <input type="text" value={row.hex} onChange={(e) => updateColor(idx, { hex: e.target.value })} className="border rounded-xl px-2 py-1" />
              <input type="number" min={0} value={row.count} onChange={(e) => updateColor(idx, { count: Math.max(0, parseInt(e.target.value || "0", 10)) })} className="border rounded-xl px-2 py-1" />
              <button onClick={() => removeColor(idx)} className="px-2 py-1 rounded-lg bg-red-50 text-red-600">X</button>
            </div>
          ))}
        </div>
      </div>
      <div className="rounded-2xl shadow bg-white p-3 overflow-hidden">
        <div ref={containerRef} className="w-full h-[75vh]">
          <svg ref={svgRef} width={dims.w} height={dims.h} viewBox={`0 0 ${dims.w} ${dims.h}`} className="w-full h-full" xmlns="http://www.w3.org/2000/svg">
            <defs>
              <filter id="plasticRealistic" x="-5%" y="-5%" width="110%" height="110%" colorInterpolationFilters="sRGB">
                <feTurbulence type="fractalNoise" baseFrequency="0.6" numOctaves="3" seed="2" result="noise" />
                <feDisplacementMap in="SourceGraphic" in2="noise" scale="1.1" xChannelSelector="R" yChannelSelector="G" result="distorted" />
                <feGaussianBlur in="distorted" stdDeviation="0.2" result="softened" />
                <feSpecularLighting in="noise" surfaceScale="2" specularConstant="0.5" specularExponent="18" lighting-color="#ffffff" result="spec">
                  <feDistantLight azimuth="220" elevation="50" />
                </feSpecularLighting>
                <feComposite in="spec" in2="SourceAlpha" operator="in" result="highlight" />
                <feBlend in="softened" in2="highlight" mode="screen" />
              </filter>
            </defs>
            <rect x={0} y={0} width={dims.w} height={dims.h} fill={bg} />
            {prepared.placed.map((hex, i) => {
              const c = cells[i];
              const pts = trianglePoints(c.cx, c.cy, triSize, c.up).map((p) => p.join(",")).join(" ");
              const rng = makeRng(seed + i);
              const variation = rng();
              return <Triangle key={i} points={pts} fill={hex} variation={variation} />;
            })}
          </svg>
        </div>
        <div className="flex justify-between items-center pt-3 text-sm text-gray-600">
          <div>Capacidad: <b>{capacity}</b> • Usando: <b>{prepared.target}</b> • Grid: <b>{cols}</b>×<b>{rows}</b></div>
          <div>Con variaciones de tono y brillo para simular plástico reciclado.</div>
        </div>
      </div>
    </div>
  );
}
