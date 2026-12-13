export const winterLayerId = "public.traffic.winter_maintenance";
export const winterProviderLayerId = "traffic.winter_maintenance";
export const winterVersion = "sim-winter-roads-v1";
export const winterWarnings = ["NDIC_WINTER_NOT_CONFIGURED", "WINTER_VIEW_TRUNCATED", "WINTER_DATA_FILTERED"] as const;
export type WinterWarning = (typeof winterWarnings)[number];
const priorities = ["1A", "1B", "2", "3", "external", "unmaintained", "unclassified"] as const;
const surfaces = ["ice", "snow", "slush", "wet", "dry", "other"] as const;
type Advisory = { version: typeof winterVersion; advisoryOnly: true };
export type WinterArea = {
  kind: "area_report";
  scope: "area_reference";
  source: "ndic_ddr";
  featureId: string;
  region: string;
  section: string;
  surface: (typeof surfaces)[number];
  caution: boolean;
  observedAt: string;
  validFrom: string;
  validUntil: string;
};
export type WinterPlan = {
  kind: "plan";
  scope: "segment";
  source: "tsk";
  priority: (typeof priorities)[number];
  publishedAt: string;
  validUntil: string;
};
export type WinterRoute = Advisory & {
  mapLayerId: typeof winterProviderLayerId;
  status: "not_evaluated" | "unavailable" | "nearby_reports" | "no_nearby_reports";
  truncated: boolean;
  notices: (WinterArea & { distanceFromRouteM: number })[];
};
type Point = [number, number];
export type WinterGeometry = { type: "Point"; coordinates: Point } | { type: "LineString"; coordinates: Point[] };
export type WinterFeature = {
  id: string;
  type: "Feature";
  geometry: WinterGeometry;
  properties: {
    layer: "traffic";
    layerId: typeof winterLayerId;
    providerId: "sim.situation-data";
    providerLayerId: typeof winterProviderLayerId;
    sourceId: "winter_maintenance";
    category: "winter_plan" | "winter_area_report";
    label: string;
    featureId: string;
    observedAt: string;
    validUntil: string;
    stale: false;
    severity: "info" | "advisory";
    confidence: number;
    license: { name: string; attribution: string; url?: string };
    providerProperties: { winterRoads: Advisory & (WinterPlan | WinterArea) };
  };
};
export type WinterCollection = {
  contractVersion: "cop-winter-roads-v1";
  type: "FeatureCollection";
  generatedAt: string;
  features: WinterFeature[];
  warnings: WinterWarning[];
};

type Dict = Record<string, unknown>;
export function record(x: unknown): x is Dict {
  return !!x && typeof x === "object" && !Array.isArray(x);
}
function text(x: unknown, max = 256): x is string {
  return typeof x === "string" && x.length <= max && x.trim().length > 0 && !/[\p{Cc}<>]/u.test(x);
}
function only(x: Dict, keys: string[]) {
  return Object.keys(x).every((k) => keys.includes(k));
}
export function winterTime(x: unknown): number {
  if (typeof x !== "string" || !/^\d{4}-\d\d-\d\dT\d\d:\d\d:\d\d(?:\.\d{1,9})?(?:Z|[+-]\d\d:\d\d)$/u.test(x))
    return NaN;
  const day = Date.parse(x.slice(0, 10));
  return Number.isFinite(day) && new Date(day).toISOString().slice(0, 10) === x.slice(0, 10) ? Date.parse(x) : NaN;
}
function advisory(x: Dict): x is Dict & Advisory {
  return x.version === winterVersion && x.advisoryOnly === true;
}
function area(x: Dict, now: number, extra: string[]): x is Dict & WinterArea {
  const observed = winterTime(x.observedAt),
    from = winterTime(x.validFrom),
    until = winterTime(x.validUntil);
  return (
    only(x, [
      "kind",
      "scope",
      "source",
      "featureId",
      "region",
      "section",
      "surface",
      "caution",
      "observedAt",
      "validFrom",
      "validUntil",
      ...extra
    ]) &&
    x.kind === "area_report" &&
    x.source === "ndic_ddr" &&
    x.scope === "area_reference" &&
    text(x.featureId) &&
    x.featureId.startsWith("winter:ndic:") &&
    text(x.region) &&
    text(x.section) &&
    surfaces.some((s) => s === x.surface) &&
    typeof x.caution === "boolean" &&
    observed <= now &&
    from <= now &&
    now < until &&
    until <= observed + 7200000
  );
}
function plan(x: Dict, now: number): x is Dict & WinterPlan {
  return (
    only(x, ["version", "advisoryOnly", "kind", "scope", "source", "priority", "publishedAt", "validUntil"]) &&
    x.kind === "plan" &&
    x.scope === "segment" &&
    x.source === "tsk" &&
    priorities.some((p) => p === x.priority) &&
    winterTime(x.publishedAt) <= now &&
    now < winterTime(x.validUntil)
  );
}
// A partial or expired notice set cannot be recast as "no_nearby_reports".
export function validWinterRoute(x: unknown, now: number): x is WinterRoute {
  if (
    !record(x) ||
    !advisory(x) ||
    !only(x, ["version", "advisoryOnly", "status", "mapLayerId", "truncated", "notices"]) ||
    x.mapLayerId !== winterProviderLayerId ||
    typeof x.truncated !== "boolean" ||
    !Array.isArray(x.notices) ||
    x.notices.length > 12
  )
    return false;
  if (!x.notices.length)
    return !x.truncated && ["not_evaluated", "unavailable", "no_nearby_reports"].some((s) => s === x.status);
  const ids = new Set<string>();
  return (
    x.status === "nearby_reports" &&
    x.notices.every((item: unknown) => {
      if (!record(item) || !area(item, now, ["distanceFromRouteM"]) || ids.has(item.featureId)) return false;
      ids.add(item.featureId);
      const d = item.distanceFromRouteM;
      return typeof d === "number" && Number.isInteger(d) && d >= 0 && d <= 5000;
    })
  );
}
function point(x: unknown): x is Point {
  return (
    Array.isArray(x) &&
    x.length === 2 &&
    Number.isFinite(x[0]) &&
    Number.isFinite(x[1]) &&
    Math.abs(x[0]) <= 180 &&
    Math.abs(x[1]) <= 90
  );
}
// Reconstruct only fields in the COP contract. In particular, keep raw provider metadata out.
export function readWinterFeature(x: unknown, now: number): WinterFeature | undefined {
  if (!record(x) || x.type !== "Feature" || !text(x.id) || !record(x.properties) || !record(x.geometry)) return;
  const p = x.properties,
    g = x.geometry;
  if (
    p.layer !== "traffic" ||
    p.sourceId !== "winter_maintenance" ||
    p.providerLayerId !== winterProviderLayerId ||
    p.layerId !== winterLayerId ||
    p.providerId !== "sim.situation-data" ||
    p.featureId !== x.id ||
    p.stale !== false ||
    !text(p.label, 512) ||
    !text(p.observedAt) ||
    !text(p.validUntil) ||
    !record(p.providerProperties) ||
    !record(p.license) ||
    !text(p.license.name) ||
    !text(p.license.attribution, 512) ||
    !(p.severity === "info" || p.severity === "advisory") ||
    typeof p.confidence !== "number" ||
    !(p.confidence >= 0 && p.confidence <= 1)
  )
    return;
  const w = p.providerProperties.winterRoads;
  if (!record(w) || !advisory(w) || p.validUntil !== w.validUntil) return;
  let geometry: WinterGeometry, detail: Advisory & (WinterPlan | WinterArea);
  if (plan(w, now)) {
    if (
      !x.id.startsWith("winter:tsk:") ||
      p.observedAt !== w.publishedAt ||
      p.category !== "winter_plan" ||
      g.type !== "LineString" ||
      !Array.isArray(g.coordinates) ||
      g.coordinates.length < 2 ||
      g.coordinates.length > 50000 ||
      !g.coordinates.every(point)
    )
      return;
    geometry = { type: g.type, coordinates: g.coordinates };
    detail = w;
  } else if (area(w, now, ["version", "advisoryOnly"])) {
    if (
      x.id !== w.featureId ||
      p.observedAt !== w.observedAt ||
      p.category !== "winter_area_report" ||
      (p.validFrom !== undefined && p.validFrom !== w.validFrom) ||
      g.type !== "Point" ||
      !point(g.coordinates)
    )
      return;
    geometry = { type: g.type, coordinates: g.coordinates };
    detail = w;
  } else return;
  return {
    type: "Feature",
    id: x.id,
    geometry,
    properties: {
      layer: "traffic",
      layerId: winterLayerId,
      providerLayerId: winterProviderLayerId,
      providerId: "sim.situation-data",
      sourceId: "winter_maintenance",
      label: p.label,
      category: detail.kind === "plan" ? "winter_plan" : "winter_area_report",
      featureId: x.id,
      observedAt: p.observedAt,
      validUntil: p.validUntil,
      stale: false,
      severity: p.severity,
      confidence: p.confidence,
      license: {
        name: p.license.name,
        attribution: p.license.attribution,
        ...(p.license.url === "https://creativecommons.org/licenses/by/4.0/" ? { url: p.license.url } : {})
      },
      providerProperties: { winterRoads: detail }
    }
  };
}
