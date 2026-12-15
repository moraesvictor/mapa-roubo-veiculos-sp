export interface Resumo {
  mediana: number;
  min: number;
  max: number;
  amostras: number[];
}

export function mediana(valores: number[]): number {
  const ordenados = [...valores].sort((a, b) => a - b);
  const meio = Math.floor(ordenados.length / 2);
  if (ordenados.length % 2) return ordenados[meio] ?? NaN;
  return ((ordenados[meio - 1] ?? NaN) + (ordenados[meio] ?? NaN)) / 2;
}

export function resumir(valores: number[]): Resumo {
  return { mediana: mediana(valores), min: Math.min(...valores), max: Math.max(...valores), amostras: valores };
}

export function indiceDaMediana(valores: number[]): number {
  const alvo = mediana(valores);
  let melhor = 0;
  valores.forEach((v, i) => {
    if (Math.abs(v - alvo) < Math.abs((valores[melhor] ?? 0) - alvo)) melhor = i;
  });
  return melhor;
}
