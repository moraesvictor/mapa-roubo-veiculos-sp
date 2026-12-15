import type { RespostaGeometria } from "@mapa/core";
import { cellToBoundary } from "h3-js";

export function geometriaDe(celulas: string[]): RespostaGeometria {
  return {
    type: "FeatureCollection",
    features: celulas.map((h3) => ({ type: "Feature", id: h3, properties: { h3 }, geometry: { type: "Polygon", coordinates: [cellToBoundary(h3, true) as [number, number][]] } })),
  };
}
