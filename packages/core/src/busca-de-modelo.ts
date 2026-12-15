import { simplificar } from "./busca.ts";

export const APELIDOS_DE_MARCA: Readonly<Record<string, string>> = {
  VW: "VOLKSWAGEN",
  VOLKSWAGEM: "VOLKSWAGEN",
  VOLKWAGEN: "VOLKSWAGEN",
  GM: "CHEVROLET",
  CHEV: "CHEVROLET",
  HYUNDAY: "HYUNDAI",
  HYUNDA: "HYUNDAI",
  "M.BENZ": "MERCEDES-BENZ",
  MERCEDES: "MERCEDES-BENZ",
  MMC: "MITSUBISHI",
  LR: "LAND ROVER",
  "JTA-SUZUKI": "SUZUKI",
  JTZ: "HAOJUE",
  RE: "ROYAL ENFIELD",
  CAOACHERY: "CAOA CHERY",
  "HARLEY DAVIDSON": "HARLEY-DAVIDSON",
  MOTTUS: "MOTTU",
};

export interface ModeloBuscavel {
  familia: string;
  nome: string;
  total: number | null;
}

export type Encaixe = "exato" | "inicio" | "palavras" | "parecido";

export interface ModeloEncontrado<T extends ModeloBuscavel> {
  modelo: T;
  encaixe: Encaixe;
}

const PESO: Record<Encaixe, number> = { exato: 4, inicio: 3, palavras: 2, parecido: 1 };
export const MINIMO_DE_LETRAS_DO_MODELO = 2;

const pedacos = (texto: string) =>
  simplificar(texto)
    .replace(/([a-z])(\d)/g, "$1 $2")
    .replace(/(\d)([a-z])/g, "$1 $2")
    .split(" ")
    .filter(Boolean);

const APELIDOS = Object.entries(APELIDOS_DE_MARCA).map(([apelido, marca]) => [pedacos(apelido), pedacos(marca)] as const);

function trocarApelidos(termos: string[]): string[] {
  const saida: string[] = [];
  for (let i = 0; i < termos.length; ) {
    const achado = APELIDOS.find(([apelido]) => apelido.every((p, k) => termos[i + k] === p));
    if (achado) {
      saida.push(...achado[1]);
      i += achado[0].length;
    } else saida.push(termos[i++] ?? "");
  }
  return saida;
}

export const errosAceitos = (tamanho: number) => (tamanho <= 3 ? 0 : tamanho <= 6 ? 1 : 2);

function distancia(a: string, b: string, soPrefixo: boolean): number {
  const linhas: number[][] = [Array.from({ length: b.length + 1 }, (_, j) => j)];
  for (let i = 1; i <= a.length; i++) {
    const linha = [i];
    for (let j = 1; j <= b.length; j++) {
      const custo = a[i - 1] === b[j - 1] ? 0 : 1;
      let melhor = Math.min((linhas[i - 1]?.[j] ?? 0) + 1, (linha[j - 1] ?? 0) + 1, (linhas[i - 1]?.[j - 1] ?? 0) + custo);
      if (i > 1 && j > 1 && a[i - 1] === b[j - 2] && a[i - 2] === b[j - 1]) melhor = Math.min(melhor, (linhas[i - 2]?.[j - 2] ?? 0) + 1);
      linha.push(melhor);
    }
    linhas.push(linha);
  }
  return soPrefixo ? Math.min(...(linhas[a.length] ?? [0])) : (linhas[a.length]?.[b.length] ?? 0);
}

export const distanciaDeEdicao = (a: string, b: string) => distancia(a, b, false);

const digitos = (texto: string) => texto.replace(/\D/g, "");

interface Indice {
  termos: string[];
  sufixos: string[];
}

function indexar(modelo: ModeloBuscavel): Indice {
  const termos = pedacos(modelo.familia);
  return { termos, sufixos: termos.map((_, i) => termos.slice(i).join("")) };
}

function termoCasa(consulta: string, termo: string, ultimo: boolean) {
  if (termo === consulta || (ultimo && termo.startsWith(consulta))) return true;
  return consulta.length >= 4 && !/\d/.test(consulta) && distancia(consulta, termo, ultimo) <= 1;
}

function encaixar(consulta: string[], indice: Indice): Encaixe | null {
  const junto = consulta.join("");
  if (indice.sufixos.includes(junto)) return "exato";
  if (indice.sufixos.some((s) => s.startsWith(junto))) return "inicio";
  if (consulta.every((c, k) => indice.termos.some((t) => termoCasa(c, t, k === consulta.length - 1)))) return "palavras";
  const limite = errosAceitos(junto.length);
  if (limite && indice.sufixos.some((s) => digitos(s).startsWith(digitos(junto)) && distancia(junto, s, true) <= limite)) return "parecido";
  return null;
}

const variantes = (texto: string) => {
  const termos = pedacos(texto);
  const trocados = trocarApelidos(termos);
  return trocados.join(" ") === termos.join(" ") ? [termos] : [termos, trocados];
};

const porRelevancia = <T extends ModeloBuscavel>(a: ModeloEncontrado<T>, b: ModeloEncontrado<T>) =>
  PESO[b.encaixe] - PESO[a.encaixe] || (b.modelo.total ?? 0) - (a.modelo.total ?? 0) || a.modelo.nome.localeCompare(b.modelo.nome, "pt-BR");

export function buscarModelos<T extends ModeloBuscavel>(modelos: readonly T[], texto: string, limite = 6): ModeloEncontrado<T>[] {
  const consultas = variantes(texto).filter((c) => c.join("").length >= MINIMO_DE_LETRAS_DO_MODELO);
  if (!consultas.length) return [];
  const achados: ModeloEncontrado<T>[] = [];
  for (const modelo of modelos) {
    const indice = indexar(modelo);
    const encaixes = consultas.map((c) => encaixar(c, indice)).filter((e) => e !== null);
    const melhor = encaixes.sort((a, b) => PESO[b] - PESO[a])[0];
    if (melhor) achados.push({ modelo, encaixe: melhor });
  }
  return achados.sort(porRelevancia).slice(0, limite);
}

export function modeloMaisParecido<T extends ModeloBuscavel>(modelos: readonly T[], texto: string): T | null {
  const consultas = variantes(texto).map((c) => c.join(""));
  const tamanho = Math.max(0, ...consultas.map((c) => c.length));
  if (tamanho < MINIMO_DE_LETRAS_DO_MODELO) return null;
  let melhor: { modelo: T; erros: number } | null = null;
  for (const modelo of modelos) {
    const { sufixos } = indexar(modelo);
    const erros = Math.min(...consultas.flatMap((c) => sufixos.map((s) => distancia(c, s, false))));
    if (!melhor || erros < melhor.erros || (erros === melhor.erros && (modelo.total ?? 0) > (melhor.modelo.total ?? 0))) melhor = { modelo, erros };
  }
  return melhor && melhor.erros <= Math.ceil(tamanho / 2) ? melhor.modelo : null;
}
