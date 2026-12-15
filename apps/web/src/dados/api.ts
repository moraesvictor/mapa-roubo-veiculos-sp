import { useCallback, useEffect, useState } from "react";
import type { z } from "zod";

const BASE = (import.meta.env.VITE_API as string | undefined) ?? "/api";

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
  ) {
    super(message);
  }

  get tipo(): "base-carregando" | "limite" | "outro" {
    return this.status === 503 ? "base-carregando" : this.status === 429 ? "limite" : "outro";
  }

  get liberadoEm(): number {
    return this.ocorridoEm + (this.tentarEmS ?? ESPERA_PADRAO_DO_LIMITE_S) * 1000;
  }
}

const cache = new Map<string, Promise<unknown>>();

export function carregar<T>(caminho: string, schema: z.ZodType<T>): Promise<T> {
  const emCache = cache.get(caminho);
  if (emCache) return emCache as Promise<T>;
  const promessa = fetch(`${BASE}${caminho}`, { headers: { accept: "application/json" } })
    .then(async (res) => {
      if (!res.ok) throw new ErroDaApi(`Resposta ${res.status} em ${caminho}`, res.status, segundosDoRetryAfter(res.headers.get("retry-after")));
      return schema.parse(await res.json());
    })
    .catch((erro: unknown) => {
      cache.delete(caminho);
      throw erro instanceof ErroDaApi ? erro : new ErroDaApi(erro instanceof Error ? erro.message : String(erro), null);
    });
  cache.set(caminho, promessa);
  return promessa;
}

export function limparCache() {
  cache.clear();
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
