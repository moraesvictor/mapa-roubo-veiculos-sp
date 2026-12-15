export const REPOSITORIO = "https://github.com/moraesvictor/mapa-roubo-veiculos-sp";

export type ContextoDoProblema =
  | { tipo: "area"; celula: string; filtros: string; consulta: string; atualizadoAte: string }
  | { tipo: "modelo"; veiculo: string; familia: string; nome: string; atualizadoAte: string };

const data = (iso: string) => iso.slice(0, 10).split("-").reverse().join("/");

export function linkDoProblema(contexto: ContextoDoProblema) {
  const titulo = contexto.tipo === "area" ? `Problema no dado: área ${contexto.celula}` : `Problema no dado: ${contexto.nome} (${contexto.veiculo})`;
  const linhas =
    contexto.tipo === "area"
      ? [`Área (célula H3): ${contexto.celula}`, `Filtros: ${contexto.filtros}`, `Consulta: ${contexto.consulta || "sem filtros"}`]
      : [`Modelo: ${contexto.nome}`, `Família: ${contexto.familia}`, `Veículo: ${contexto.veiculo}`];
  const params = new URLSearchParams({
    template: "problema-no-dado.yml",
    title: titulo,
    contexto: [...linhas, `Dados até: ${data(contexto.atualizadoAte)}`].join("\n"),
  });
  return `${REPOSITORIO}/issues/new?${params.toString()}`;
}
