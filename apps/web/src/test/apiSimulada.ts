import { limparCache } from "../dados/api.ts";

export function simularApi(respostas: Record<string, unknown>) {
  const original = globalThis.fetch;
  limparCache();
  globalThis.fetch = (async (entrada: RequestInfo | URL) => {
    const url = typeof entrada === "string" ? entrada : entrada instanceof URL ? entrada.href : entrada.url;
    const caminho = url.replace(/^https?:\/\/[^/]+/, "");
    const resposta = respostas[caminho];
    if (resposta === "pendente") return new Promise<Response>(() => undefined);
    if (resposta === undefined || resposta === "erro") return new Response("{}", { status: resposta === "erro" ? 500 : 404 });
    return new Response(JSON.stringify(resposta), { status: 200 });
  }) as typeof fetch;
  return () => {
    globalThis.fetch = original;
    limparCache();
  };
}
