import { mkdtemp, readdir, readFile, rm } from "node:fs/promises";
import { tmpdir } from "node:os";
import { join } from "node:path";
import { criarApp } from "@mapa/bff/src/app.ts";
import { criarObservabilidade } from "@mapa/bff/src/observabilidade.ts";
import { AO_NORTE, CENTRO, cepFalso, montarBase } from "@mapa/bff/src/teste/fixture.ts";
import { arquivoDaCopia, PASTA_DA_COPIA, VERSAO_DA_COPIA } from "@mapa/core";
import { afterAll, beforeAll, describe, expect, it } from "vitest";
import { gerarCopia, type Copia } from "./gerar.ts";

let base: Awaited<ReturnType<typeof montarBase>>;
let pasta: string;
let destino: string;
let copia: Copia;
const bff = () => criarApp(base.base, cepFalso, criarObservabilidade({ registrar: () => undefined }));

beforeAll(async () => {
  base = await montarBase();
  pasta = await mkdtemp(join(tmpdir(), "copia-"));
  destino = join(pasta, "copia");
  copia = await gerarCopia(bff(), destino);
}, 60_000);

afterAll(async () => {
  await base.descartar();
  await rm(pasta, { recursive: true, force: true });
});

const lerDaCopia = async (caminho: string) => {
  const arquivo = arquivoDaCopia(caminho);
  if (!arquivo) throw new Error(`${caminho} fora da cópia`);
  return readFile(join(destino, arquivo.slice(PASTA_DA_COPIA.length)), "utf8");
};

const contar = async (dir: string): Promise<number> => {
  const itens = await readdir(dir, { withFileTypes: true });
  let n = 0;
  for (const item of itens) n += item.isDirectory() ? await contar(join(dir, item.name)) : 1;
  return n;
};

describe("cópia estática", () => {
  it.each([
    "/v1/sobre",
    "/v1/geometria",
    "/v1/zonas",
    "/v1/zonas?veiculo=moto",
    "/v1/zonas?periodo=noite,madrugada&veiculo=moto",
    "/v1/zonas?veiculo=moto&periodo=madrugada,noite",
    "/v1/zonas?tipo=furto&dia=fim-de-semana&periodo=hora-incerta",
    "/v1/zonas?veiculo=carro,moto&tipo=furto,roubo",
    "/v1/zonas?veiculo=moto&modelo=HONDA%20CG%20160",
    `/v1/area/${CENTRO}`,
    `/v1/area/${AO_NORTE}`,
    "/v1/modelos?veiculo=moto",
    "/v1/modelos?veiculo=carro",
    "/v1/ranking?veiculo=moto&limite=10",
    "/v1/ranking?veiculo=moto&tipo=furto&limite=10",
    "/v1/ranking?veiculo=carro",
    "/v1/modelo?veiculo=moto&familia=HONDA%20CG%20160",
  ])("tem o mesmo corpo que o BFF em %s", async (caminho) => {
    const resposta = await bff().request(caminho);
    expect(resposta.status).toBe(200);
    expect(await lerDaCopia(caminho)).toBe(await resposta.text());
  });

  it("deixa de fora o que não tem combinação finita", () => {
    expect(arquivoDaCopia("/v1/cep/01310200")).toBeNull();
    expect(arquivoDaCopia("/v1/rua?nome=Avenida%20Paulista")).toBeNull();
  });

  it("não gera área com filtro", async () => {
    await expect(lerDaCopia(`/v1/area/${CENTRO}?veiculo=moto`)).rejects.toThrow(/ENOENT/);
  });

  it("registra versão, data da base e contagem de arquivos", async () => {
    const versao = JSON.parse(await readFile(join(destino, VERSAO_DA_COPIA.slice(PASTA_DA_COPIA.length)), "utf8")) as Copia;
    const saude = (await (await bff().request("/healthz")).json()) as { versao: string; atualizadoAte: string };
    expect(versao).toEqual(copia);
    expect(versao.versao).toBe(saude.versao);
    expect(versao.atualizadoAte).toBe(saude.atualizadoAte);
    expect(versao.porRota["/v1/zonas"]?.arquivos).toBeGreaterThanOrEqual(837);
    expect(await contar(destino)).toBe(versao.arquivos + 1);
  });

  it("não deixa a pasta pela metade quando o BFF falha", async () => {
    const quebrado = { request: (caminho: string) => (caminho.startsWith("/v1/area/") ? new Response("{}", { status: 500 }) : bff().request(caminho)) };
    await expect(gerarCopia(quebrado, destino)).rejects.toThrow(/500/);
    expect(await contar(destino)).toBe(copia.arquivos + 1);
    expect(await readdir(pasta)).toEqual(["copia"]);
  });
});
