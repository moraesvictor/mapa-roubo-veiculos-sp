import { spawn, spawnSync, type ChildProcess } from "node:child_process";
import { existsSync } from "node:fs";
import { mkdir, mkdtemp, rm, writeFile } from "node:fs/promises";
import { createRequire } from "node:module";
import { tmpdir } from "node:os";
import { join } from "node:path";
import puppeteer, { type Browser, type HTTPRequest, type Page } from "puppeteer-core";
import { servirEstatico } from "../../medir/src/servidor.ts";
import { escreverRelatorio } from "./relatorio.ts";
import { focoEncoberto, problemasDeEspacamento, problemasDeReflow, rodarAxe, type Achados } from "./verificacoes.ts";

const PORTA_WEB = Number(process.env.A11Y_PORTA_WEB ?? 4600);
const PORTA_BFF = Number(process.env.A11Y_PORTA_BFF ?? 4601);
const RAIZ = new URL("../../../", import.meta.url).pathname;
const DIST = join(RAIZ, "apps/web/dist");
const DADOS = process.env.DADOS ?? join(RAIZ, "data/tmp/pipeline/mapa.duckdb");
const DESTINO = join(RAIZ, "docs/acessibilidade");
const BRUTO = join(RAIZ, "data/tmp/a11y");
const CAMINHO_DO_AXE = createRequire(import.meta.url).resolve("axe-core/axe.min.js");
const VERSAO_DO_AXE = (createRequire(import.meta.url)("axe-core/package.json") as { version: string }).version;

export const TELAS = {
  celular: { width: 390, height: 844, deviceScaleFactor: 2, isMobile: true, hasTouch: true },
  desktop: { width: 1280, height: 800, deviceScaleFactor: 1, isMobile: false, hasTouch: false },
  reflow: { width: 320, height: 640, deviceScaleFactor: 1, isMobile: false, hasTouch: false },
} as const;

export type Tela = keyof typeof TELAS;

interface Contexto {
  area: string;
  familia: string;
}

export interface Cenario {
  nome: string;
  caminho: (c: Contexto) => string;
  api?: "lenta" | "erro";
  localizacao?: "negada";
  acao?: (aba: Page) => Promise<void>;
  telas?: Tela[];
  semEspera?: boolean;
}

export interface Resultado extends Achados {
  cenario: string;
  tela: Tela;
  url: string;
}

const log = (mensagem: string) => process.stdout.write(`${mensagem}\n`);
const pausa = (ms: number) => new Promise((r) => setTimeout(r, ms));

async function clicar(aba: Page, seletor: string) {
  await aba.waitForSelector(seletor, { timeout: 15_000 });
  await aba.$eval(seletor, (e) => (e as HTMLElement).click());
}

async function digitar(aba: Page, seletor: string, texto: string) {
  await aba.waitForSelector(seletor, { timeout: 15_000 });
  await aba.focus(seletor);
  await aba.keyboard.type(texto, { delay: 20 });
  await pausa(800);
}

const negarLocalizacao = async (aba: Page) => {
  await clicar(aba, 'button[aria-label="Centralizar na minha localização"]');
  await clicar(aba, '[role="dialog"]:not([hidden]) button[aria-describedby]');
  await aba.waitForFunction(() => document.querySelector('[role="dialog"]:not([hidden]) [role="status"]')?.textContent?.includes("Sem acesso"), { timeout: 10_000 });
};

const TODAS: Tela[] = ["celular", "desktop", "reflow"];
const SEM_REFLOW: Tela[] = ["celular", "desktop"];

export const CENARIOS: Cenario[] = [
  { nome: "Início", caminho: () => "/", telas: TODAS },
  { nome: "Início · carregando", caminho: () => "/", api: "lenta", semEspera: true, telas: SEM_REFLOW },
  { nome: "Lugar · mapa", caminho: () => "/lugar", telas: TODAS },
  { nome: "Lugar · carregando", caminho: () => "/lugar", api: "lenta", semEspera: true, telas: SEM_REFLOW },
  { nome: "Lugar · erro", caminho: () => "/lugar", api: "erro", telas: SEM_REFLOW },
  { nome: "Lugar · área aberta", caminho: (c) => `/lugar?area=${c.area}`, telas: TODAS },
  { nome: "Lugar · filtros abertos", caminho: () => "/lugar", acao: (aba) => clicar(aba, 'button[aria-label="Abrir filtros"]'), telas: TODAS },
  {
    nome: "Lugar · mapa com foco de teclado",
    caminho: () => "/lugar",
    acao: async (aba) => {
      await aba.waitForSelector('[role="application"]');
      await aba.$eval('[role="application"]', (e) => (e as HTMLElement).focus());
      await aba.keyboard.press("ArrowRight");
      await pausa(500);
    },
    telas: SEM_REFLOW,
  },
  { nome: "Lugar · localização negada", caminho: () => "/lugar", localizacao: "negada", acao: negarLocalizacao, telas: SEM_REFLOW },
  { nome: "Tabela · cidade", caminho: () => "/lugar/tabela", telas: TODAS },
  { nome: "Tabela · área", caminho: (c) => `/lugar/tabela?area=${c.area}`, telas: TODAS },
  { nome: "Tabela · erro", caminho: (c) => `/lugar/tabela?area=${c.area}`, api: "erro", telas: SEM_REFLOW },
  { nome: "Busca", caminho: () => "/lugar/busca", telas: TODAS },
  { nome: "Busca · sugestões", caminho: () => "/lugar/busca", acao: (aba) => digitar(aba, 'input[type="search"]', "augusta"), telas: TODAS },
  { nome: "Busca · nada encontrado", caminho: () => "/lugar/busca", acao: (aba) => digitar(aba, 'input[type="search"]', "zzqxwv"), telas: SEM_REFLOW },
  {
    nome: "Busca · localização negada",
    caminho: () => "/lugar/busca",
    localizacao: "negada",
    acao: async (aba) => {
      await clicar(aba, "button[aria-describedby]");
      await aba.waitForFunction(() => document.querySelector("main")?.textContent?.includes("Sem acesso"), { timeout: 10_000 });
    },
    telas: SEM_REFLOW,
  },
  { nome: "Meu veículo", caminho: () => "/meu-veiculo", telas: TODAS },
  { nome: "Meu veículo · sugestões", caminho: () => "/meu-veiculo", acao: (aba) => digitar(aba, 'input[role="combobox"]', "cg 160"), telas: TODAS },
  { nome: "Meu veículo · não encontrado", caminho: () => "/meu-veiculo", acao: (aba) => digitar(aba, 'input[role="combobox"]', "zzqxwv"), telas: SEM_REFLOW },
  { nome: "Meu veículo · erro", caminho: () => "/meu-veiculo", api: "erro", telas: SEM_REFLOW },
  { nome: "Resultado do modelo", caminho: (c) => `/meu-veiculo/moto/${encodeURIComponent(c.familia)}`, telas: TODAS },
  {
    nome: "Resultado do modelo · como tabela",
    caminho: (c) => `/meu-veiculo/moto/${encodeURIComponent(c.familia)}`,
    acao: (aba) => clicar(aba, "button[aria-pressed]"),
    telas: SEM_REFLOW,
  },
  { nome: "Resultado do modelo · sem registros", caminho: () => "/meu-veiculo/moto/MODELO-QUE-NAO-EXISTE", telas: SEM_REFLOW },
  { nome: "Resultado do modelo · carregando", caminho: (c) => `/meu-veiculo/moto/${encodeURIComponent(c.familia)}`, api: "lenta", semEspera: true, telas: SEM_REFLOW },
  { nome: "Ranking", caminho: () => "/ranking", telas: TODAS },
  { nome: "Ranking · seu modelo", caminho: (c) => `/ranking?veiculo=moto&seu=${encodeURIComponent(c.familia)}`, telas: SEM_REFLOW },
  { nome: "Ranking · erro", caminho: () => "/ranking", api: "erro", telas: SEM_REFLOW },
  { nome: "Sobre", caminho: () => "/sobre", telas: TODAS },
  { nome: "Página não encontrada", caminho: () => "/nao-existe", telas: SEM_REFLOW },
];

async function esperar(url: string, limiteMs = 60_000) {
  const fim = Date.now() + limiteMs;
  while (Date.now() < fim) {
    if (await fetch(url).then((r) => r.ok).catch(() => false)) return;
    await pausa(300);
  }
  throw new Error(`${url} não respondeu em ${limiteMs} ms`);
}

async function subirBff(): Promise<ChildProcess> {
  if (!existsSync(DADOS)) throw new Error(`Base não encontrada: ${DADOS}. Rode o pipeline ou passe DADOS=<arquivo .duckdb>.`);
  const bff = spawn(process.execPath, ["apps/bff/src/server.ts"], { cwd: RAIZ, env: { ...process.env, PORT: String(PORTA_BFF), DADOS }, stdio: ["ignore", "ignore", "inherit"] });
  await esperar(`http://127.0.0.1:${PORTA_BFF}/health`);
  return bff;
}

async function contextoDosDados(): Promise<Contexto> {
  const api = `http://127.0.0.1:${PORTA_BFF}`;
  const zonas = (await (await fetch(`${api}/v1/zonas`)).json()) as { celulas: [string, number][] };
  const ranking = (await (await fetch(`${api}/v1/ranking?veiculo=moto&limite=1`)).json()) as { itens: { familia: string }[] };
  const maior = [...zonas.celulas].sort((a, b) => b[1] - a[1])[0];
  const primeiro = ranking.itens[0];
  if (!maior || !primeiro) throw new Error("A base não tem áreas ou modelos para montar os cenários");
  return { area: maior[0], familia: primeiro.familia };
}

function construir() {
  if (process.argv.includes("--sem-build")) return;
  log("build: pnpm build");
  const resultado = spawnSync("pnpm", ["build"], { cwd: RAIZ, stdio: "inherit" });
  if (resultado.status !== 0) throw new Error("pnpm build falhou");
}

async function prepararAba(navegador: Browser, cenario: Cenario, tela: Tela) {
  const contexto = await navegador.createBrowserContext();
  const aba = await contexto.newPage();
  await aba.setViewport(TELAS[tela]);
  await aba.emulateMediaFeatures([{ name: "prefers-reduced-motion", value: "reduce" }]);
  if (cenario.localizacao === "negada")
    await aba.evaluateOnNewDocument(() => {
      const negar = (_: PositionCallback, erro?: PositionErrorCallback | null) =>
        setTimeout(() => erro?.({ code: 1, message: "negada", PERMISSION_DENIED: 1, POSITION_UNAVAILABLE: 2, TIMEOUT: 3 } as GeolocationPositionError), 50);
      Object.defineProperty(navigator, "geolocation", { value: { getCurrentPosition: negar, watchPosition: () => 0, clearWatch: () => undefined } });
    });
  if (cenario.api) {
    await aba.setRequestInterception(true);
    aba.on("request", (pedido: HTTPRequest) => {
      if (!new URL(pedido.url()).pathname.startsWith("/api/")) return void pedido.continue();
      if (cenario.api === "erro") return void pedido.respond({ status: 500, contentType: "application/json", body: '{"erro":"falha simulada"}' });
    });
  }
  return { contexto, aba };
}

async function esperarConteudo(aba: Page) {
  await aba
    .waitForFunction(
      () => {
        const main = document.querySelector("main");
        if (!main || !main.textContent?.trim()) return false;
        if (main.querySelector('[aria-busy="true"]')) return false;
        return !/Carregando/.test(main.textContent);
      },
      { timeout: 20_000, polling: 200 },
    )
    .catch(() => log("  aviso: a página ainda mostrava carregamento depois de 20 s"));
  await pausa(600);
}

async function rodarCenario(navegador: Browser, cenario: Cenario, tela: Tela, contexto: Contexto): Promise<Resultado> {
  const url = cenario.caminho(contexto);
  const { contexto: ctx, aba } = await prepararAba(navegador, cenario, tela);
  try {
    await aba.goto(`http://localhost:${PORTA_WEB}${url}`, { waitUntil: "domcontentloaded", timeout: 60_000 });
    if (cenario.semEspera) await pausa(1500);
    else await esperarConteudo(aba);
    if (cenario.acao) {
      await cenario.acao(aba);
      await pausa(400);
    }
    await aba.addScriptTag({ path: CAMINHO_DO_AXE });
    const axe = await rodarAxe(aba);
    const reflow = tela === "reflow" ? await problemasDeReflow(aba) : [];
    const espacamento = tela !== "reflow" && !cenario.acao && !cenario.api ? await problemasDeEspacamento(aba) : [];
    const foco = tela !== "reflow" && !cenario.acao ? await focoEncoberto(aba) : { encobertos: [], parciais: [], paradas: 0 };
    return { cenario: cenario.nome, tela, url, axe, reflow, espacamento, foco };
  } finally {
    await ctx.close();
  }
}

async function principal() {
  construir();
  await mkdir(BRUTO, { recursive: true });
  const perfil = await mkdtemp(join(tmpdir(), "a11y-chrome-"));
  const parar: (() => unknown)[] = [];
  try {
    const bff = await subirBff();
    parar.push(() => bff.kill());
    const web = await servirEstatico({ raiz: DIST, porta: PORTA_WEB, portaDaApi: PORTA_BFF });
    parar.push(() => new Promise((r) => web.close(r)));
    const navegador = await puppeteer.launch({
      executablePath: process.env.CHROME_PATH ?? "/usr/bin/google-chrome",
      headless: true,
      userDataDir: perfil,
      args: ["--no-first-run", "--no-default-browser-check", "--enable-unsafe-swiftshader"],
    });
    parar.push(() => navegador.close());
    const versaoDoChrome = await navegador.version();
    const dados = await contextoDosDados();
    const filtro = process.env.A11Y_CENARIO;
    const resultados: Resultado[] = [];
    for (const cenario of CENARIOS.filter((c) => !filtro || c.nome.includes(filtro)))
      for (const tela of cenario.telas ?? SEM_REFLOW) {
        log(`${cenario.nome} · ${tela}`);
        resultados.push(await rodarCenario(navegador, cenario, tela, dados));
      }
    const commit = spawnSync("git", ["rev-parse", "--short", "HEAD"], { cwd: RAIZ, encoding: "utf8" }).stdout.trim();
    const execucao = { data: new Date().toISOString(), commit, chrome: versaoDoChrome, axe: VERSAO_DO_AXE, telas: TELAS, resultados };
    await writeFile(join(BRUTO, "varredura.json"), `${JSON.stringify(execucao, null, 2)}\n`);
    if (!filtro) await writeFile(join(DESTINO, "varredura.md"), escreverRelatorio(execucao));
    const total = resultados.reduce((s, r) => s + r.axe.length + r.reflow.length + r.espacamento.length + r.foco.encobertos.length, 0);
    log(`${resultados.length} combinações de cenário e tela, ${total} problema(s). Detalhe: ${join(BRUTO, "varredura.json")}`);
    if (total > 0) process.exitCode = 1;
  } finally {
    for (const p of parar.reverse()) await Promise.resolve(p()).catch(() => undefined);
    await rm(perfil, { recursive: true, force: true }).catch(() => undefined);
  }
}

await principal();
