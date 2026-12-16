import { readFileSync, writeFileSync } from "node:fs";

const repositorio = process.env.DADOS_REPO;
const token = readFileSync("/run/secrets/github_token_dados", "utf8").trim();
const cabecalhos = { authorization: `Bearer ${token}`, "x-github-api-version": "2022-11-28" };

const resposta = await fetch(`https://api.github.com/repos/${repositorio}/releases/latest`, {
  headers: { ...cabecalhos, accept: "application/vnd.github+json" },
});
if (!resposta.ok) throw new Error(`release mais recente de ${repositorio}: HTTP ${resposta.status}`);
const release = (await resposta.json()) as { tag_name: string; assets?: { name: string; url: string; size: number }[] };
const asset = release.assets?.find((a) => a.name === "mapa.duckdb");
if (!asset) throw new Error(`release ${release.tag_name} sem o asset mapa.duckdb`);

const arquivo = await fetch(asset.url, { headers: { ...cabecalhos, accept: "application/octet-stream" } });
if (!arquivo.ok) throw new Error(`download de ${asset.name}: HTTP ${arquivo.status}`);
writeFileSync("/mapa.duckdb", Buffer.from(await arquivo.arrayBuffer()));
console.log(`${release.tag_name}: ${asset.size} bytes`);
