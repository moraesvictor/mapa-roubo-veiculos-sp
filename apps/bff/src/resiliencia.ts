import { createHash, createHmac, randomBytes } from "node:crypto";
import { criarLru } from "./cache.ts";

export interface EnderecoDoCep {
  logradouro?: string;
  bairro?: string;
  localidade?: string;
  uf?: string;
  erro?: boolean | string;
}

export type ConsultarCep = (cep: string, sinal: AbortSignal) => Promise<EnderecoDoCep | null>;

export type ResultadoDoCep = { tipo: "encontrado"; endereco: EnderecoDoCep } | { tipo: "indisponivel"; tentarEmS: number | null };

export interface OpcoesDoCep {
  timeoutMs?: number;
  falhasParaAbrir?: number;
  abertoPorMs?: number;
  validadeMs?: number;
  itens?: number;
  agora?: () => number;
  contarCache?: (resultado: "hit" | "miss") => void;
}

export function protegerCep(
  consultar: ConsultarCep,
  { timeoutMs = 3000, falhasParaAbrir = 5, abertoPorMs = 30_000, validadeMs = 24 * 3600_000, itens = 5000, agora = Date.now, contarCache = () => undefined }: OpcoesDoCep = {},
) {
  const cache = criarLru<{ expira: number; endereco: EnderecoDoCep }>(itens);
  let falhasSeguidas = 0;
  let abertoAte = 0;
  let sondando = false;

  const consultarComTimeout = (cep: string) => {
    const sinal = AbortSignal.timeout(timeoutMs);
    const estourou = new Promise<never>((_, rejeitar) => sinal.addEventListener("abort", () => rejeitar(new Error("timeout")), { once: true }));
    return Promise.race([consultar(cep, sinal), estourou]);
  };

  return async (cep: string): Promise<ResultadoDoCep> => {
    const chave = createHash("sha256").update(cep).digest("base64url");
    const guardado = cache.obter(chave);
    if (guardado && guardado.expira > agora()) {
      contarCache("hit");
      return { tipo: "encontrado", endereco: guardado.endereco };
    }
    contarCache("miss");
    const inicio = agora();
    if (inicio < abertoAte) return { tipo: "indisponivel", tentarEmS: Math.ceil((abertoAte - inicio) / 1000) };
    const meioAberto = falhasSeguidas >= falhasParaAbrir;
    if (meioAberto && sondando) return { tipo: "indisponivel", tentarEmS: Math.ceil(abertoPorMs / 1000) };
    sondando = meioAberto;
    try {
      const endereco = await consultarComTimeout(cep);
      if (!endereco) throw new Error("resposta inválida");
      falhasSeguidas = 0;
      cache.guardar(chave, { expira: agora() + validadeMs, endereco });
      return { tipo: "encontrado", endereco };
    } catch {
      falhasSeguidas += 1;
      if (falhasSeguidas >= falhasParaAbrir) abertoAte = agora() + abertoPorMs;
      return { tipo: "indisponivel", tentarEmS: falhasSeguidas >= falhasParaAbrir ? Math.ceil(abertoPorMs / 1000) : null };
    } finally {
      if (meioAberto) sondando = false;
    }
  };
}

export interface OpcoesDoLimitador {
  porMinuto: number;
  agora?: () => number;
  maximoDeClientes?: number;
}

export function criarLimitador({ porMinuto, agora = Date.now, maximoDeClientes = 10_000 }: OpcoesDoLimitador) {
  const segredo = randomBytes(32);
  const janelas = new Map<string, { inicio: number; usadas: number }>();
  const MINUTO = 60_000;

  return (cliente: string): { permitido: true } | { permitido: false; tentarEmS: number } => {
    const chave = createHmac("sha256", segredo).update(cliente).digest("base64url");
    const t = agora();
    let janela = janelas.get(chave);
    if (!janela || t - janela.inicio >= MINUTO) {
      if (!janela && janelas.size >= maximoDeClientes) {
        for (const [k, j] of janelas) if (t - j.inicio >= MINUTO) janelas.delete(k);
        if (janelas.size >= maximoDeClientes) return { permitido: true };
      }
      janela = { inicio: t, usadas: 0 };
      janelas.set(chave, janela);
    }
    janela.usadas += 1;
    return janela.usadas <= porMinuto ? { permitido: true } : { permitido: false, tentarEmS: Math.max(1, Math.ceil((janela.inicio + MINUTO - t) / 1000)) };
  };
}

export type Limitador = ReturnType<typeof criarLimitador>;
