import { spawn, spawnSync, type ChildProcess } from "node:child_process";
import { mkdir, mkdtemp, readFile, rm, writeFile } from "node:fs/promises";
import { cpus, platform, release, tmpdir, totalmem } from "node:os";
import { basename, join } from "node:path";
import { launch } from "chrome-launcher";
import lighthouse, { type Result } from "lighthouse";
import { screenEmulationMetrics, throttling, userAgents } from "lighthouse/core/config/constants.js";
import puppeteer from "puppeteer-core";
import { medirBundle } from "./bundle.ts";
import { indiceDaMediana, mediana, resumir, type Resumo } from "./estatistica.ts";
import { escreverResumo } from "./resumo.ts";
import { servirEstatico } from "./servidor.ts";

export const PAGINAS = ["/", "/lugar", "/lugar/tabela", "/meu-veiculo", "/ranking", "/sobre"];
export const PAGINAS_COM_MAPA = ["/lugar"];
export const METRICAS = {
  lcp: "largest-contentful-paint",
  tbt: "total-blocking-time",
  cls: "cumulative-layout-shift",
  fcp: "first-contentful-paint",
  si: "speed-index",
} as const;
export const CATEGORIAS = ["performance", "accessibility", "best-practices", "seo"] as const;
export const MEDIDA_DO_MAPA = "mapa-pronto";

const PORTA_WEB = Number(process.env.MEDIR_PORTA_WEB ?? 4280);
const PORTA_BFF = Number(process.env.MEDIR_PORTA_BFF ?? 3280);
const EXECUCOES = Number(process.env.MEDIR_EXECUCOES ?? 5);
const RAIZ = new URL("../../../", import.meta.url).pathname;
const DIST = join(RAIZ, "apps/web/dist");
const DESTINO = join(RAIZ, "docs/performance");
const ROTULO = process.env.MEDIR_ROTULO ?? "baseline";
const RELATORIOS = join(process.env.MEDIR_RELATORIOS ?? join(RAIZ, "data/tmp/performance"), `${ROTULO}-${new Date().toISOString().replace(/[:.]/g, "-")}`);

export interface Oportunidade {
  id: string;
  titulo: string;
  execucoes: number;
  economiaMs: number;
  economiaBytes: number;
}

export interface ResultadoDaPagina {
  pagina: string;
  categorias: Record<(typeof CATEGORIAS)[number], Resumo>;
  metricas: Record<keyof typeof METRICAS, Resumo>;
  mapaProntoLighthouseMs?: Resumo;
  mapaProntoMs?: Resumo;
  oportunidades: Oportunidade[];
  relatorios: string[];
}

const log = (mensagem: string) => process.stdout.write(`${mensagem}\n`);

function construir() {
  if (process.argv.includes("--sem-build")) return;
  log("build: pnpm build");
  const resultado = spawnSync("pnpm", ["build"], { cwd: RAIZ, stdio: "inherit" });
  if (resultado.status !== 0) throw new Error("pnpm build falhou");
}

async function esperar(url: string, limiteMs = 60_000) {
  const fim = Date.now() + limiteMs;
  while (Date.now() < fim) {
    const ok = await fetch(url).then((r) => r.ok).catch(() => false);
    if (ok) return;
    await new Promise((r) => setTimeout(r, 300));
  }
  throw new Error(`${url} não respondeu em ${limiteMs} ms`);
}

async function subirBff(): Promise<ChildProcess> {
  const bff = spawn(process.execPath, ["apps/bff/src/server.ts"], { cwd: RAIZ, env: { ...process.env, PORT: String(PORTA_BFF) }, stdio: ["ignore", "ignore", "inherit"] });
  await esperar(`http://127.0.0.1:${PORTA_BFF}/health`);
  return bff;
}

function oportunidadesDe(lhr: Result) {
  const lista: { id: string; titulo: string; ms: number; bytes: number }[] = [];
  for (const ref of lhr.categories["performance"]?.auditRefs ?? []) {
    const auditoria = lhr.audits[ref.id];
    if (!auditoria || auditoria.score === null || auditoria.score >= 0.9) continue;
    if (Object.values(METRICAS).includes(ref.id as never)) continue;
    const economia = auditoria.metricSavings ?? {};
    const detalhes = auditoria.details as { overallSavingsMs?: number; overallSavingsBytes?: number } | undefined;
    const ms = Math.max(economia.LCP ?? 0, economia.FCP ?? 0, economia.TBT ?? 0, detalhes?.overallSavingsMs ?? 0);
    const bytes = detalhes?.overallSavingsBytes ?? 0;
    if (ms <= 0 && bytes <= 0) continue;
    lista.push({ id: ref.id, titulo: auditoria.title, ms, bytes });
  }
  return lista;
}

function agregarOportunidades(porExecucao: ReturnType<typeof oportunidadesDe>[]): Oportunidade[] {
  const porId = new Map<string, { titulo: string; ms: number[]; bytes: number[] }>();
  for (const execucao of porExecucao)
    for (const o of execucao) {
      const atual = porId.get(o.id) ?? { titulo: o.titulo, ms: [], bytes: [] };
      atual.ms.push(o.ms);
      atual.bytes.push(o.bytes);
      porId.set(o.id, atual);
    }
  return [...porId.entries()]
    .filter(([, v]) => v.ms.length * 2 > porExecucao.length)
    .map(([id, v]) => ({ id, titulo: v.titulo, execucoes: v.ms.length, economiaMs: Math.round(mediana(v.ms)), economiaBytes: Math.round(mediana(v.bytes)) }))
    .sort((a, b) => b.economiaMs - a.economiaMs || b.economiaBytes - a.economiaBytes)
    .slice(0, 5);
}

function mapaProntoNoLighthouse(lhr: Result): number | undefined {
  const itens = (lhr.audits["user-timings"]?.details as { items?: { name: string; timingType: string; duration?: number; startTime?: number }[] } | undefined)?.items ?? [];
  const medida = itens.find((i) => i.name === MEDIDA_DO_MAPA && i.timingType === "Measure");
  return medida?.duration;
}

async function auditar(porta: number, pagina: string): Promise<ResultadoDaPagina> {
  const lhrs: Result[] = [];
  const relatorios: string[] = [];
  const nome = pagina === "/" ? "inicio" : pagina.slice(1).replace(/\//g, "-");
  for (let i = 1; i <= EXECUCOES; i++) {
    log(`lighthouse ${pagina} ${i}/${EXECUCOES}`);
    const resultado = await lighthouse(`http://localhost:${PORTA_WEB}${pagina}`, { port: porta, output: "html", logLevel: "error", onlyCategories: [...CATEGORIAS] });
    if (!resultado) throw new Error(`Lighthouse não devolveu resultado para ${pagina}`);
    if (resultado.lhr.runtimeError) throw new Error(`${pagina}: ${resultado.lhr.runtimeError.message}`);
    const arquivo = join(RELATORIOS, `${nome}-${i}.html`);
    await writeFile(arquivo, String(resultado.report));
    relatorios.push(basename(arquivo));
    lhrs.push(resultado.lhr);
  }
  const categorias = Object.fromEntries(CATEGORIAS.map((c) => [c, resumir(lhrs.map((l) => Math.round((l.categories[c]?.score ?? 0) * 100)))])) as ResultadoDaPagina["categorias"];
  const metricas = Object.fromEntries(Object.entries(METRICAS).map(([chave, id]) => [chave, resumir(lhrs.map((l) => l.audits[id]?.numericValue ?? NaN))])) as ResultadoDaPagina["metricas"];
  const mapa = lhrs.map(mapaProntoNoLighthouse).filter((v): v is number => v !== undefined);
  return {
    pagina,
    categorias,
    metricas,
    ...(mapa.length ? { mapaProntoLighthouseMs: resumir(mapa) } : {}),
    oportunidades: agregarOportunidades(lhrs.map(oportunidadesDe)),
    relatorios,
  };
}

async function medirMapa(porta: number, pagina: string): Promise<Resumo> {
  const navegador = await puppeteer.connect({ browserURL: `http://127.0.0.1:${porta}`, defaultViewport: null });
  const perfil = throttling.mobileSlow4G;
  const tela = screenEmulationMetrics.mobile;
  if (!tela) throw new Error("Perfil de tela mobile do Lighthouse não encontrado");
  const amostras: number[] = [];
  try {
    for (let i = 1; i <= EXECUCOES; i++) {
      log(`mapa pronto ${pagina} ${i}/${EXECUCOES}`);
      const contexto = await navegador.createBrowserContext();
      try {
        const aba = await contexto.newPage();
        await aba.emulate({
          userAgent: userAgents.mobile,
          viewport: { width: tela.width, height: tela.height, deviceScaleFactor: tela.deviceScaleFactor, isMobile: true, hasTouch: true },
        });
        await aba.emulateNetworkConditions({
          latency: perfil.requestLatencyMs,
          download: (perfil.downloadThroughputKbps * 1024) / 8,
          upload: (perfil.uploadThroughputKbps * 1024) / 8,
        });
        await aba.emulateCPUThrottling(perfil.cpuSlowdownMultiplier);
        await aba.goto(`http://localhost:${PORTA_WEB}${pagina}`, { waitUntil: "domcontentloaded", timeout: 120_000 });
        const duracao = await aba.waitForFunction((nome) => performance.getEntriesByName(nome, "measure")[0]?.duration, { timeout: 180_000, polling: 200 }, MEDIDA_DO_MAPA);
        amostras.push(Math.round(Number(await duracao.jsonValue())));
      } finally {
        await contexto.close();
      }
    }
  } finally {
    await navegador.disconnect();
  }
  return resumir(amostras);
}

function maquina(versaoDoChrome: string, versaoDoLighthouse: string) {
  const sistema = spawnSync("lsb_release", ["-ds"], { encoding: "utf8" }).stdout?.trim() || `${platform()} ${release()}`;
  return {
    cpu: cpus()[0]?.model.trim() ?? "desconhecida",
    nucleos: cpus().length,
    memoriaGb: Math.round(totalmem() / 1024 ** 3),
    sistema: `${sistema} (kernel ${release()})`,
    node: process.version,
    chrome: versaoDoChrome,
    lighthouse: versaoDoLighthouse,
  };
}

async function principal() {
  construir();
  await mkdir(RELATORIOS, { recursive: true });
  await mkdir(DESTINO, { recursive: true });
  const bundle = await medirBundle(DIST);
  const perfil = await mkdtemp(join(tmpdir(), "medir-chrome-"));
  const processos: { parar: () => unknown }[] = [];
  try {
    const bff = await subirBff();
    processos.push({ parar: () => bff.kill() });
    const web = await servirEstatico({ raiz: DIST, porta: PORTA_WEB, portaDaApi: PORTA_BFF });
    processos.push({ parar: () => web.close() });
    await esperar(`http://127.0.0.1:${PORTA_WEB}/api/health`);

    const chrome = await launch({
      ...(process.env.CHROME_PATH ? { chromePath: process.env.CHROME_PATH } : {}),
      userDataDir: perfil,
      chromeFlags: ["--headless=new", "--no-first-run", "--no-default-browser-check", "--enable-unsafe-swiftshader"],
    });
    processos.push({ parar: () => chrome.kill() });
    const versaoDoChrome = ((await (await fetch(`http://127.0.0.1:${chrome.port}/json/version`)).json()) as { Browser: string }).Browser;
    const versaoDoLighthouse = (JSON.parse(await readFile(new URL("../node_modules/lighthouse/package.json", import.meta.url), "utf8")) as { version: string }).version;

    const paginas: ResultadoDaPagina[] = [];
    for (const pagina of PAGINAS) paginas.push(await auditar(chrome.port, pagina));
    for (const pagina of PAGINAS_COM_MAPA) {
      const resultado = paginas.find((p) => p.pagina === pagina);
      if (resultado) resultado.mapaProntoMs = await medirMapa(chrome.port, pagina);
    }

    const medicao = {
      rotulo: ROTULO,
      data: new Date().toISOString(),
      commit: spawnSync("git", ["rev-parse", "--short", "HEAD"], { cwd: RAIZ, encoding: "utf8" }).stdout.trim(),
      execucoesPorPagina: EXECUCOES,
      relatorios: basename(RELATORIOS),
      maquina: maquina(versaoDoChrome, versaoDoLighthouse),
      perfil: { dispositivo: "Moto G Power (Lighthouse mobile default)", tela: screenEmulationMetrics.mobile, rede: throttling.mobileSlow4G },
      bundle,
      paginas: paginas.map((p) => ({ ...p, representativa: p.relatorios[indiceDaMediana(p.metricas.lcp.amostras)] })),
    };
    await writeFile(join(DESTINO, `${ROTULO}.json`), `${JSON.stringify(medicao, null, 2)}\n`);
    if (ROTULO === "baseline") await writeFile(join(DESTINO, "README.md"), escreverResumo(medicao));
    log(`relatórios HTML: ${RELATORIOS}`);
    log(`resultado: ${join(DESTINO, `${ROTULO}.json`)}`);
  } finally {
    for (const p of processos.reverse()) await Promise.resolve(p.parar()).catch(() => undefined);
    await rm(perfil, { recursive: true, force: true }).catch(() => undefined);
  }
}

await principal();
