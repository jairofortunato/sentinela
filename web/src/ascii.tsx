import { useEffect, useRef } from "react";

/**
 * Fundo em ASCII animado com o mapa (contorno IBGE) desenhado em caracteres.
 * Cada "grupo" é uma cidade (aneis normalizados 0..1). `destaque` acende um grupo (ex.: cidade sob o mouse).
 * A cor vem de `color` do próprio canvas (CSS), então segue o tema da cidade.
 */
export type Grupo = { id: string; aneis: number[][][] };

const FUNDO = " .·:";
const DENTRO = " .:-=+*#%@";

export function AsciiMapa({ grupos, aspecto, destaque, lado = "direita" }: { grupos: Grupo[]; aspecto: number; destaque?: string | null; lado?: "direita" | "centro" }) {
  const ref = useRef<HTMLCanvasElement>(null);
  const destaqueRef = useRef(destaque);
  destaqueRef.current = destaque;

  useEffect(() => {
    const cv = ref.current!;
    const ctx = cv.getContext("2d")!;
    const reduzido = matchMedia("(prefers-reduced-motion: reduce)").matches;
    let cols = 0, rows = 0, cw = 0, ch = 0, dpr = 1;
    let mascara = new Int16Array(0); // -1 fora; i = índice do grupo
    let borda = new Uint8Array(0);
    let centro = { x: 0, y: 0, r: 1 };
    let raf = 0, ultimo = 0, visivel = true;
    const t0 = performance.now();

    function preparar() {
      const { width: w, height: h } = cv.getBoundingClientRect();
      dpr = Math.min(2, devicePixelRatio || 1);
      cv.width = Math.round(w * dpr); cv.height = Math.round(h * dpr);
      const fonte = w < 700 ? 10 : 12;
      ctx.setTransform(dpr, 0, 0, dpr, 0, 0);
      ctx.font = `${fonte}px ui-monospace, "SF Mono", Menlo, monospace`;
      ctx.textBaseline = "top";
      cw = ctx.measureText("M").width; ch = Math.round(fonte * 1.25);
      cols = Math.ceil(w / cw); rows = Math.ceil(h / ch);

      // área do mapa em células
      const largo = w >= 900 && lado === "direita";
      const ax0 = largo ? cols * 0.52 : cols * 0.06, ax1 = cols * 0.96;
      const ay0 = rows * 0.08, ay1 = rows * 0.94;
      const W = aspecto >= 1 ? 1 : aspecto, H = aspecto >= 1 ? 1 / aspecto : 1; // tamanho do mapa em unidades normalizadas
      const AW = (ax1 - ax0) * cw, AH = (ay1 - ay0) * ch;
      const k = Math.min(AW / W, AH / H); // pixels por unidade
      const offx = ax0 * cw + (AW - W * k) / 2, offy = ay0 * ch + (AH - H * k) / 2;
      const off = new OffscreenCanvas(cols, rows);
      const o = off.getContext("2d", { willReadFrequently: true })!;
      mascara = new Int16Array(cols * rows).fill(-1); borda = new Uint8Array(cols * rows);
      let sx = 0, sy = 0, n = 0;
      grupos.forEach((g, gi) => {
        o.clearRect(0, 0, cols, rows);
        o.fillStyle = "#fff";
        const p = new Path2D();
        for (const anel of g.aneis) anel.forEach(([x = 0, y = 0], j) => {
          const px = (offx + x * k) / cw, py = (offy + y * k) / ch;
          j ? p.lineTo(px, py) : p.moveTo(px, py);
        });
        o.fill(p, "evenodd");
        const d = o.getImageData(0, 0, cols, rows).data;
        for (let i = 0; i < cols * rows; i++) if (d[i * 4 + 3]! > 110 && mascara[i] === -1) { mascara[i] = gi; sx += i % cols; sy += Math.floor(i / cols); n++; }
      });
      for (let y = 0; y < rows; y++) for (let x = 0; x < cols; x++) {
        const i = y * cols + x, m = mascara[i]!;
        if (m < 0) continue;
        const viz = [x > 0 ? mascara[i - 1] : -1, x < cols - 1 ? mascara[i + 1] : -1, y > 0 ? mascara[i - cols] : -1, y < rows - 1 ? mascara[i + cols] : -1];
        if (viz.some((v) => v !== m)) borda[i] = 1;
      }
      centro = { x: n ? sx / n : cols / 2, y: n ? sy / n : rows / 2, r: Math.max(cols, rows) * 0.6 };
    }

    function quadro(agora: number) {
      raf = requestAnimationFrame(quadro);
      if (!visivel || agora - ultimo < 45) return;
      ultimo = agora;
      desenhar((agora - t0) / 1000);
    }

    function desenhar(t: number) {
      const { width: w, height: h } = cv.getBoundingClientRect();
      ctx.clearRect(0, 0, w, h);
      const cor = getComputedStyle(cv).color;
      const revela = reduzido ? 9 : Math.min(1.2, t / 1.8) * centro.r * 1.6;
      const varre = reduzido ? -99 : ((t * 6) % (rows + 20)) - 10;
      const dIdx = grupos.findIndex((g) => g.id === destaqueRef.current);
      // 4 camadas de opacidade, uma string por linha em cada
      const camadas = [0.10, 0.35, 0.7, 1] as const;
      for (let y = 0; y < rows; y++) {
        const linhas = camadas.map(() => [] as string[]);
        for (let x = 0; x < cols; x++) {
          const i = y * cols + x, m = mascara[i]!;
          const onda = (Math.sin(x * 0.11 + t * 0.9) + Math.sin(y * 0.33 - t * 0.7) + Math.sin((x + y) * 0.05 + t * 0.5)) / 6 + 0.5;
          let c = " ", cam = 0;
          const dist = Math.hypot(x - centro.x, (y - centro.y) * (ch / cw));
          if (m >= 0 && dist <= revela) {
            const aceso = dIdx < 0 || m === dIdx;
            if (borda[i]) { c = "#"; cam = aceso ? 3 : 1; }
            else {
              const v = Math.min(0.999, onda * 0.8 + 0.25 + (Math.abs(y - varre) < 1.5 ? 0.35 : 0));
              c = DENTRO[Math.floor(v * DENTRO.length)]!; cam = aceso ? (dIdx >= 0 ? 3 : 2) : 1;
            }
          } else if (m >= 0) {
            c = FUNDO[Math.floor(onda * FUNDO.length)]!; cam = 0;
          } else {
            const v = onda * onda;
            c = v > 0.3 ? FUNDO[Math.min(3, Math.floor((v - 0.3) * 6))]! : " "; cam = 0;
          }
          for (let k = 0; k < 4; k++) linhas[k]!.push(k === cam ? c : " ");
        }
        camadas.forEach((a, k) => {
          const s = linhas[k]!.join("");
          if (!s.trim()) return;
          ctx.globalAlpha = a; ctx.fillStyle = cor;
          ctx.fillText(s, 0, y * ch);
        });
      }
      ctx.globalAlpha = 1;
    }

    preparar();
    const ro = new ResizeObserver(() => { preparar(); if (reduzido) desenhar(99); });
    ro.observe(cv);
    const io = new IntersectionObserver(([e]) => { visivel = !!e?.isIntersecting; });
    io.observe(cv);
    if (reduzido) desenhar(99); else raf = requestAnimationFrame(quadro);
    return () => { cancelAnimationFrame(raf); ro.disconnect(); io.disconnect(); };
  }, [grupos, aspecto, lado]);

  return <canvas ref={ref} className="ascii" aria-hidden />;
}
