import { arquivoDaCopia } from "@mapa/core";
import { useCallback, useEffect, useState, useSyncExternalStore } from "react";
import type { z } from "zod";

const BASE = (import.meta.env.VITE_API as string | undefined) ?? "/api";

export const LIMITE_COM_COPIA_MS = 4000;
export const LIMITE_SEM_COPIA_MS = 20_000;
export const PAUSA_DO_BFF_MS = 30_000;

export const ESPERAS_AUTOMATICAS_MS = [2000, 4000, 8000] as const;
const ESPERA_PADRAO_DO_LIMITE_S = 60;

export function segundosDoRetryAfter(valor: string | null, agora = Date.now()): number | null {
  if (!valor) return null;
  const texto = valor.trim();
  if (/^\d+$/.test(texto)) return Number(texto);
  const data = Date.parse(texto);
  return Number.isNaN(data) ? null : Math.max(0, Math.ceil((data - agora) / 1000));
}

export class ErroDaApi extends Error {
  readonly ocorridoEm = Date.now();

  constructor(
    message: string,
    readonly status: number | null,
    readonly tentarEmS: number | null = null,
    readonly semResposta = false,
  ) {
    super(message);
  }

  get tipo(): "base-carregando" | "limite" | "acordando" | "outro" {
    if (this.semResposta) return "acordando";
    return this.status === 503 ? "base-carregando" : this.status === 429 ? "limite" : "outro";
  }

  get liberadoEm(): number {
    return this.ocorridoEm + (this.tentarEmS ?? ESPERA_PADRAO_DO_LIMITE_S) * 1000;
  }
}

const cache = new Map<string, Promise<unknown>>();

let pausadoAte = 0;
let origem: "bff" | "copia" = "bff";
const ouvintes = new Set<() => void>();

function marcarOrigem(nova: "bff" | "copia") {
  if (nova === origem) return;
  origem = nova;
  for (const ouvir of ouvintes) ouvir();
}

export function useDadosDaCopia(): boolean {
  return useSyncExternalStore(
    (ouvir) => {
      ouvintes.add(ouvir);
      return () => ouvintes.delete(ouvir);
    },
    () => origem === "copia",
  );
}

async function perguntarAoBff(caminho: string, limiteMs: number): Promise<Response> {
  const controle = new AbortController();
  const prazo = setTimeout(() => controle.abort(), limiteMs);
  try {
    return await fetch(`${BASE}${caminho}`, { headers: { accept: "application/json" }, signal: controle.signal });
  } finally {
    clearTimeout(prazo);
  }
}

async function lerDaCopia<T>(arquivo: string, schema: z.ZodType<T>): Promise<T | null> {
  try {
    const res = await fetch(arquivo, { headers: { accept: "application/json" } });
    if (!res.ok) return null;
    const lido = schema.safeParse(await res.json());
    return lido.success ? lido.data : null;
  } catch {
    return null;
  }
}

async function buscar<T>(caminho: string, schema: z.ZodType<T>): Promise<T> {
  const arquivo = arquivoDaCopia(caminho);
  if (arquivo && Date.now() < pausadoAte) {
    const salvos = await lerDaCopia(arquivo, schema);
    if (salvos !== null) {
      marcarOrigem("copia");
      return salvos;
    }
  }

  let falha: ErroDaApi;
  try {
    const res = await perguntarAoBff(caminho, arquivo ? LIMITE_COM_COPIA_MS : LIMITE_SEM_COPIA_MS);
    if (!res.ok) {
      const erro = new ErroDaApi(`Resposta ${res.status} em ${caminho}`, res.status, segundosDoRetryAfter(res.headers.get("retry-after")));
      if (res.status < 500) throw erro;
      falha = erro;
    } else {
      const lido = schema.safeParse(await res.json().catch(() => undefined));
      if (lido.success) {
        pausadoAte = 0;
        marcarOrigem("bff");
        return lido.data;
      }
      falha = new ErroDaApi(`Resposta inesperada em ${caminho}`, null, null, true);
    }
  } catch (erro) {
    if (erro instanceof ErroDaApi) throw erro;
    falha = new ErroDaApi(erro instanceof Error ? erro.message : String(erro), null, null, true);
  }

  if (arquivo) {
    pausadoAte = Date.now() + PAUSA_DO_BFF_MS;
    const salvos = await lerDaCopia(arquivo, schema);
    if (salvos !== null) {
      marcarOrigem("copia");
      return salvos;
    }
  }
  throw falha;
}

export function carregar<T>(caminho: string, schema: z.ZodType<T>): Promise<T> {
  const emCache = cache.get(caminho);
  if (emCache) return emCache as Promise<T>;
  const promessa = buscar(caminho, schema).catch((erro: unknown) => {
    cache.delete(caminho);
    throw erro instanceof ErroDaApi ? erro : new ErroDaApi(erro instanceof Error ? erro.message : String(erro), null);
  });
  cache.set(caminho, promessa);
  return promessa;
}

export function limparCache() {
  cache.clear();
  pausadoAte = 0;
  marcarOrigem("bff");
}

export type Recurso<T> =
  | { estado: "carregando"; dados: T | undefined; tentarDeNovo: () => void }
  | { estado: "pronto"; dados: T; tentarDeNovo: () => void }
  | { estado: "erro"; dados: T | undefined; erro: ErroDaApi; tentarDeNovo: () => void; tentandoSozinho: boolean };

export function useRecurso<T>(caminho: string | null, schema: z.ZodType<T>): Recurso<T> | null {
  const [resultado, setResultado] = useState<{ caminho: string; tentativa: number; dados?: T; erro?: ErroDaApi } | null>(null);
  const [tentativa, setTentativa] = useState(0);
  const [automaticas, setAutomaticas] = useState<{ caminho: string | null; feitas: number }>({ caminho: null, feitas: 0 });
  const tentarDeNovo = useCallback(() => {
    setAutomaticas({ caminho: null, feitas: 0 });
    setTentativa((t) => t + 1);
  }, []);

  useEffect(() => {
    if (!caminho) return;
    let vivo = true;
    carregar(caminho, schema).then(
      (dados) => vivo && setResultado({ caminho, tentativa, dados }),
      (erro: ErroDaApi) =>
        vivo && setResultado((anterior) => ({ caminho, tentativa, erro, ...(anterior?.dados === undefined ? {} : { dados: anterior.dados }) })),
    );
    return () => {
      vivo = false;
    };
  }, [caminho, schema, tentativa]);

  const atual = caminho && resultado?.caminho === caminho ? resultado : null;
  const feitas = automaticas.caminho === caminho ? automaticas.feitas : 0;
  const espera = atual?.erro?.tipo === "base-carregando" && atual.tentativa === tentativa ? ESPERAS_AUTOMATICAS_MS[feitas] : undefined;

  useEffect(() => {
    if (espera === undefined) return;
    const t = setTimeout(() => {
      setAutomaticas({ caminho, feitas: feitas + 1 });
      setTentativa((n) => n + 1);
    }, espera);
    return () => clearTimeout(t);
  }, [espera, caminho, feitas]);

  if (!caminho) return null;
  const anteriores = resultado?.dados;
  if (atual?.erro) {
    const tentandoSozinho = atual.erro.tipo === "base-carregando" && (espera !== undefined || atual.tentativa !== tentativa);
    return { estado: "erro", erro: atual.erro, dados: anteriores, tentarDeNovo, tentandoSozinho };
  }
  if (atual?.dados !== undefined) return { estado: "pronto", dados: atual.dados, tentarDeNovo };
  return { estado: "carregando", dados: anteriores, tentarDeNovo };
}
