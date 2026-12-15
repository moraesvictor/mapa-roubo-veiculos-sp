import { RespostaGeometria } from "@mapa/core";
import { carregar } from "./api.ts";

export type ResultadoDaLocalizacao = { estado: "permitido"; area: string } | { estado: "fora" } | { estado: "negado" } | { estado: "indisponivel" };

export function areaMaisPerto(geometria: RespostaGeometria, lon: number, lat: number): string | null {
  let melhor: string | null = null;
  let distancia = Infinity;
  for (const f of geometria.features) {
    const anel = f.geometry.coordinates[0] ?? [];
    const [x, y] = anel.reduce(([a, b], [lo, la]) => [a + lo / anel.length, b + la / anel.length], [0, 0]);
    const d = ((x - lon) * Math.cos((lat * Math.PI) / 180)) ** 2 + (y - lat) ** 2;
    if (d < distancia) [distancia, melhor] = [d, f.id];
  }
  return Math.sqrt(distancia) * 111 <= 2 ? melhor : null;
}

function posicaoAtual(): Promise<GeolocationCoordinates> {
  return new Promise((resolver, rejeitar) => {
    navigator.geolocation.getCurrentPosition(({ coords }) => resolver(coords), rejeitar, { enableHighAccuracy: false, maximumAge: 300_000, timeout: 10_000 });
  });
}

export async function localizarArea(): Promise<ResultadoDaLocalizacao> {
  if (!("geolocation" in navigator) || !navigator.geolocation) return { estado: "indisponivel" };
  let coords: GeolocationCoordinates;
  try {
    coords = await posicaoAtual();
  } catch (erro) {
    return (erro as GeolocationPositionError | undefined)?.code === 1 ? { estado: "negado" } : { estado: "indisponivel" };
  }
  try {
    const geometria = await carregar("/v1/geometria", RespostaGeometria);
    const area = areaMaisPerto(geometria, coords.longitude, coords.latitude);
    return area ? { estado: "permitido", area } : { estado: "fora" };
  } catch {
    return { estado: "indisponivel" };
  }
}
