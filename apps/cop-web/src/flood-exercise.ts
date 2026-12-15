import type { SketchDrawingFeature } from "./cop-data";

export const floodUnderpass = [14.3974, 50.1585] as const;
export const floodAssemblyPoint = [14.4108, 50.1568] as const;
export const floodExerciseArea = "Modelové dolní nábřeží u Roztok";
export const floodExercisePath = "/cviceni/povoden";
export const floodExerciseView = { bearing: 0, center: [14.4005, 50.156] as [number, number], pitch: 0, zoom: 13.1 };
export const floodExerciseStorageKey = "cop.flood-exercise.v1";

export function readFloodExercise() {
  try {
    const raw = sessionStorage.getItem(floodExerciseStorageKey);
    if (!raw || raw.length > 20000) return null;
    const saved: unknown = JSON.parse(raw);
    if (!saved || typeof saved !== "object") return null;
    const { accepted, step, task, taskDraft, line, handoff } = saved as Record<string, unknown>;
    const fields = {
      accepted: accepted === true,
      task: typeof task === "string" ? task.trim().slice(0, 120) : "",
      taskDraft: typeof taskDraft === "string" ? taskDraft.slice(0, 120) : "Ověřit stav podjezdu",
      line: floodExerciseLine(line),
      handoff: handoff === true
    };
    const maxStep = !fields.accepted ? 1 : !fields.task || !fields.line ? 2 : !fields.handoff ? 3 : 4;
    const restoredStep = typeof step === "number" && Number.isInteger(step) && step > 0 ? Math.min(step, maxStep) : 0;
    return { ...fields, step: restoredStep as 0 | 1 | 2 | 3 | 4 };
  } catch {
    return null;
  }
}

type FloodExerciseReport = {
  id: string;
  category: "road_blockage" | "volunteer_point";
  title: string;
  source: string;
  description: string;
  coordinates: readonly [number, number];
  minute: number;
};

export const floodExerciseReports: readonly [FloodExerciseReport, FloodExerciseReport, FloodExerciseReport] = [
  {
    id: "underpass-a",
    category: "road_blockage",
    title: "Uzavřený podjezd",
    source: "Cvičné hlášení z terénu",
    description: "Voda stojí přes celou šířku podjezdu.",
    coordinates: floodUnderpass,
    minute: 14 * 60 + 12
  },
  {
    id: "underpass-b",
    category: "road_blockage",
    title: "Neprůjezdný vjezd",
    source: "Cvičné hlášení hlídky",
    description: "Hlídka potvrzuje, že podjezdem nelze projet.",
    coordinates: [14.3988, 50.1591] as const,
    minute: 14 * 60 + 22
  },
  {
    id: "assembly",
    category: "volunteer_point",
    title: "Shromaždiště",
    source: "Cvičná zpráva obce",
    description: "Modelové shromaždiště leží mimo vyznačenou oblast.",
    coordinates: floodAssemblyPoint,
    minute: 14 * 60 + 28
  }
] as const;

export function floodExerciseIncidentSources() {
  const [first, ...others] = floodExerciseReports;
  return [
    first,
    ...others.filter(
      (report) =>
        report.category === first.category &&
        Math.abs(report.minute - first.minute) <= 120 &&
        distanceMeters(first.coordinates, report.coordinates) <= 1200
    )
  ];
}

function distanceMeters(first: readonly [number, number], second: readonly [number, number]): number {
  const radians = (degrees: number) => (degrees * Math.PI) / 180;
  const deltaLat = radians(second[1] - first[1]);
  const deltaLon = radians(second[0] - first[0]);
  const distance =
    Math.sin(deltaLat / 2) ** 2 +
    Math.cos(radians(first[1])) * Math.cos(radians(second[1])) * Math.sin(deltaLon / 2) ** 2;
  return 12_742_000 * Math.asin(Math.sqrt(distance));
}

export function floodExerciseTime(minute: number): string {
  return `${Math.floor(minute / 60)}:${String(minute % 60).padStart(2, "0")}`;
}

export function floodExerciseLine(value: unknown): [number, number][] | null {
  if (!Array.isArray(value) || value.length < 2 || value.length > 200) return null;
  const coordinates: [number, number][] = [];
  for (const point of value) {
    if (!Array.isArray(point) || point.length !== 2) return null;
    const [lon, lat] = point;
    if (
      typeof lon !== "number" ||
      typeof lat !== "number" ||
      !Number.isFinite(lon) ||
      !Number.isFinite(lat) ||
      distanceMeters(floodUnderpass, [lon, lat]) > 5000
    )
      return null;
    coordinates.push([lon, lat]);
  }
  return coordinates;
}

export function floodExerciseDrawing(line: [number, number][]): SketchDrawingFeature {
  const timestamp = new Date().toISOString();
  return {
    type: "Feature",
    id: "civic-exercise-sketch",
    geometry: { type: "LineString", coordinates: line },
    properties: {
      createdAt: timestamp,
      updatedAt: timestamp,
      drawingId: "civic-exercise-sketch",
      kind: "line",
      locked: true,
      label: "Cvičný zákres podjezdu",
      ownerDisplayName: "Operátor cvičení",
      ownerSubjectId: "demo-browser-only",
      ownerUsername: "demo",
      properties: {},
      revision: 1,
      visibility: "private",
      style: { fill: "#fbbf24", stroke: "#fbbf24", opacity: 0.9, lineWidth: 4 },
      symbol: { palette: "civil" }
    }
  };
}
