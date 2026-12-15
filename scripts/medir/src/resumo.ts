import type { Bundle, Tamanho } from "./bundle.ts";
import type { Resumo } from "./estatistica.ts";
import type { ResultadoDaPagina } from "./medir.ts";

export interface Medicao {
  rotulo: string;
  data: string;
  commit: string;
  execucoesPorPagina: number;
  maquina: { cpu: string; nucleos: number; memoriaGb: number; sistema: string; node: string; chrome: string; lighthouse: string };
  perfil: { rede: { rttMs: number; throughputKbps: number; cpuSlowdownMultiplier: number; uploadThroughputKbps: number } };
  bundle: Bundle;
  paginas: ResultadoDaPagina[];
}

const segundos = (ms: number) => `${(ms / 1000).toFixed(2)} s`;
const milis = (ms: number) => `${Math.round(ms)} ms`;
const cls = (v: number) => v.toFixed(3);
const inteiro = (v: number) => String(Math.round(v));
const kb = (bytes: number) => `${(bytes / 1024).toFixed(1)} KiB`;

const faixa = (r: Resumo, formatar: (v: number) => string) => `${formatar(r.mediana)} (${formatar(r.min)}–${formatar(r.max)})`;

const COLUNAS: { titulo: string; valor: (p: ResultadoDaPagina) => string }[] = [
  { titulo: "Performance", valor: (p) => faixa(p.categorias.performance, inteiro) },
  { titulo: "Accessibility", valor: (p) => faixa(p.categorias.accessibility, inteiro) },
  { titulo: "Best practices", valor: (p) => faixa(p.categorias["best-practices"], inteiro) },
  { titulo: "SEO", valor: (p) => faixa(p.categorias.seo, inteiro) },
  { titulo: "LCP", valor: (p) => faixa(p.metricas.lcp, segundos) },
  { titulo: "TBT", valor: (p) => faixa(p.metricas.tbt, milis) },
  { titulo: "CLS", valor: (p) => faixa(p.metricas.cls, cls) },
  { titulo: "FCP", valor: (p) => faixa(p.metricas.fcp, segundos) },
  { titulo: "Speed Index", valor: (p) => faixa(p.metricas.si, segundos) },
];

const linha = (celulas: string[]) => `| ${celulas.join(" | ")} |`;
const tabela = (cabecalho: string[], linhas: string[][]) => [linha(cabecalho), linha(cabecalho.map(() => "---")), ...linhas.map(linha)].join("\n");
const tamanho = (t: Tamanho) => [kb(t.bruto), kb(t.gzip), kb(t.brotli)];

function ruido(paginas: ResultadoDaPagina[]): string[] {
  const avisos: string[] = [];
  for (const p of paginas) {
    const instaveis = Object.entries(p.metricas)
      .filter(([chave, r]) => r.mediana > (chave === "cls" ? 0.01 : chave === "tbt" ? 50 : 0) && (r.max - r.min) / r.mediana > 0.2)
      .map(([chave, r]) => `${chave.toUpperCase()} ${Math.round(((r.max - r.min) / r.mediana) * 100)}%`);
    const perf = p.categorias.performance;
    if (perf.max - perf.min > 5) instaveis.push(`Performance score ${perf.min}–${perf.max}`);
    if (p.mapaProntoMs && (p.mapaProntoMs.max - p.mapaProntoMs.min) / p.mapaProntoMs.mediana > 0.2)
      instaveis.push(`map ready ${Math.round(((p.mapaProntoMs.max - p.mapaProntoMs.min) / p.mapaProntoMs.mediana) * 100)}%`);
    if (instaveis.length) avisos.push(`- \`${p.pagina}\`: ${instaveis.join(", ")}`);
  }
  return avisos.length ? avisos : ["- No metric spread above 20% of its median in this run."];
}

export function escreverResumo(m: Medicao): string {
  const rede = m.perfil.rede;
  const comMapa = m.paginas.filter((p) => p.mapaProntoMs);
  return `# Performance baseline

Measured on ${m.data.slice(0, 10)} (commit \`${m.commit}\`) **before any performance work**, so later changes can be compared against it with the same script. Raw numbers: [\`baseline.json\`](baseline.json).

## How to reproduce

\`\`\`bash
pnpm medir
\`\`\`

It builds every package, serves the production build of the web app on port 4280 with \`/api\` proxied to the real BFF on port 3280 (full \`data/tmp/pipeline/mapa.duckdb\`), runs Lighthouse ${m.execucoesPorPagina} times per page and the map-ready measurement ${m.execucoesPorPagina} times, stops every server and writes \`docs/performance/<label>.json\`. Only the \`baseline\` label rewrites this page. HTML reports go to \`data/tmp/performance/<label>-<timestamp>/\` (git-ignored).

| Variable | Default | What it does |
|---|---|---|
| \`MEDIR_ROTULO\` | \`baseline\` | Label of the output file, e.g. \`MEDIR_ROTULO=after-lazy-load pnpm medir\` |
| \`MEDIR_EXECUCOES\` | \`5\` | Runs per page |
| \`MEDIR_RELATORIOS\` | \`data/tmp/performance\` | Where the HTML reports go |
| \`MEDIR_PORTA_WEB\` / \`MEDIR_PORTA_BFF\` | \`4280\` / \`3280\` | Ports |
| \`CHROME_PATH\` | detected | Chrome binary |

Pass \`--sem-build\` (\`pnpm medir -- --sem-build\`) to reuse an existing build.

## Method

- **Build and server.** Production build (\`pnpm build\`), served by a small static server in \`scripts/medir\` that sends Brotli (quality 11) or gzip, \`Cache-Control: immutable\` for hashed assets and falls back to \`index.html\` for client routes. This mimics a CDN with precompressed assets; the BFF compresses its own JSON.
- **Browser.** Chrome headless (\`${m.maquina.chrome}\`) with a throwaway profile created for the run and deleted afterwards. Lighthouse ${m.maquina.lighthouse} as a pinned dev dependency.
- **Profile.** Lighthouse's default mobile config: Moto G Power screen (412×823, DPR 1.75), slow 4G (${rede.rttMs} ms RTT, ${(rede.throughputKbps / 1024).toFixed(1)} Mbps down, ${rede.uploadThroughputKbps} kbps up) and ${rede.cpuSlowdownMultiplier}× CPU slowdown, with Lighthouse's default **simulated** throttling (Lantern).
- **Runs.** ${m.execucoesPorPagina} cold runs per page (Lighthouse clears cache and storage before each run). Tables show the median and, in parentheses, min–max.
- **Why TBT instead of INP.** INP measures the delay of real user interactions (tap, click, key press), so it only exists in field data. A Lighthouse navigation has no interactions, so it reports Total Blocking Time: the sum of the main-thread time beyond 50 ms in every long task between First Contentful Paint and Time to Interactive. Long tasks are what delay the response to an input, so TBT is the lab proxy that moves with INP; the real INP will need field data (RUM) once the site is public.
- **Map ready.** The app records \`performance.measure("mapa-pronto")\` from navigation start to the first MapLibre \`idle\` event after the zone colours are applied on the first load (\`apps/web/src/mapa/MapaDeZonas.tsx\`; no visual effect). Simulated throttling only rewrites Lighthouse's own metrics, so the user timing it captures is unthrottled. The script therefore loads the map page ${m.execucoesPorPagina} more times with Puppeteer in a fresh browser context, with the same profile **applied** (DevTools network throttling with the adjusted latency/throughput Lighthouse uses for this mode, 4× CPU) and reads the measure. The unthrottled value seen by Lighthouse is kept in the JSON as \`mapaProntoLighthouseMs\`.
- **Bundle.** Every \`.js\`/\`.css\` in \`apps/web/dist/assets\`, raw, gzip (level 9) and Brotli (quality 11). "Initial" means referenced by \`index.html\`; the rest is loaded on demand (route chunks, the MapLibre chunk and its worker).

## Machine

| | |
|---|---|
| CPU | ${m.maquina.cpu} (${m.maquina.nucleos} threads) |
| RAM | ${m.maquina.memoriaGb} GB |
| OS | ${m.maquina.sistema} |
| Node | ${m.maquina.node} |
| Chrome | ${m.maquina.chrome} |
| Lighthouse | ${m.maquina.lighthouse} |

## Results by page

Median (min–max) of ${m.execucoesPorPagina} runs. Scores 0–100.

${tabela(
  ["Page", ...COLUNAS.map((c) => c.titulo)],
  m.paginas.map((p) => [`\`${p.pagina}\``, ...COLUNAS.map((c) => c.valor(p))]),
)}

### Time until the map is ready

${tabela(
  ["Page", "Applied slow 4G + 4× CPU (Puppeteer)", "Unthrottled, inside the Lighthouse run"],
  comMapa.map((p) => [`\`${p.pagina}\``, p.mapaProntoMs ? faixa(p.mapaProntoMs, segundos) : "–", p.mapaProntoLighthouseMs ? faixa(p.mapaProntoLighthouseMs, segundos) : "–"]),
)}

## Bundle

${tabela(
  ["", "Raw", "gzip", "Brotli"],
  [
    ["JS, initial", ...tamanho(m.bundle.inicial.js)],
    ["CSS, initial", ...tamanho(m.bundle.inicial.css)],
    ["JS, total", ...tamanho(m.bundle.total.js)],
    ["CSS, total", ...tamanho(m.bundle.total.css)],
  ],
)}

<details>
<summary>By chunk (${m.bundle.chunks.length})</summary>

${tabela(
  ["Chunk", "Initial", "Raw", "gzip", "Brotli"],
  m.bundle.chunks.map((c) => [`\`${c.arquivo}\``, c.inicial ? "yes" : "no", ...tamanho(c)]),
)}

</details>

## Biggest opportunities by page

Lighthouse performance audits that failed (score below 0.9) in most runs, ranked by the median estimated saving (the largest of the LCP, FCP and TBT savings Lighthouse estimates), then by bytes.

${m.paginas
  .map(
    (p) =>
      `### \`${p.pagina}\`\n\n${
        p.oportunidades.length
          ? tabela(
              ["Audit", "Estimated saving", "Bytes", "Runs"],
              p.oportunidades.map((o) => [`${o.titulo} (\`${o.id}\`)`, o.economiaMs ? milis(o.economiaMs) : "–", o.economiaBytes ? kb(o.economiaBytes) : "–", `${o.execucoes}/${m.execucoesPorPagina}`]),
            )
          : "No failing audit with an estimated saving."
      }`,
  )
  .join("\n\n")}

## What is noise

Metrics whose spread (max − min) went over 20% of the median in this run:

${ruido(m.paginas).join("\n")}

- **Simulated throttling** estimates the slow-4G/4×-CPU timings from an unthrottled load on this machine, so other processes running at the same time shift the numbers; compare runs from the same machine, with nothing heavy running in parallel, and look at the median, not a single run.
- **Base map tiles and style** come from \`tiles.openfreemap.org\` over the real network. Their latency is outside the project and mostly affects the map pages and the map-ready time.
- **Score differences of a few points** and **CLS below 0.01** are within the run-to-run variation and should not be read as changes.
- **The map-ready time under applied throttling** also depends on WebGL running in software (SwiftShader) in headless Chrome, which is slower than a phone GPU; it is meant for before/after comparison on this machine, not as an absolute value.
`;
}
