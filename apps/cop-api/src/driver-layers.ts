import type { MapCatalogLayer, MapCatalogResponse } from "./map-catalog.js";

export const driverIds = [
  "public.traffic.road_events",
  "public.traffic.flow",
  "public.traffic.winter_maintenance",
  "public.weather.radar_precipitation",
  "public.weather.radar_nowcast",
  "public.safety.weather_alerts",
  "public.weather.webcams",
  "public.safety.flood",
  "public.weather.wind_field",
  "public.safety.fire",
  "public.mobile.network",
  "reference.infrastructure.healthcare",
  "public.outdoor.community_reports"
] as const;
const labels = [
  "Dopravní události",
  "Rychlost provozu",
  "Zimní údržba",
  "Srážkový radar",
  "Předpověď srážek",
  "Meteorologické výstrahy",
  "Kamery",
  "Vodní stavy",
  "Vítr",
  "Požáry",
  "Mobilní síť",
  "Zdravotnictví",
  "Komunitní hlášení"
];
const policies = [
  ["traffic", ["road_srti_lod", "tpeg2"], ["road_traffic_event"]],
  ["traffic", ["tpeg2"], ["road_traffic_flow"]],
  ["traffic.winter_maintenance", ["winter_maintenance"]],
  ["weather_radar_precipitation", ["chmi_weather_radar"]],
  ["weather_radar_nowcast", ["chmi_weather_radar"]],
  ["weather_alerts", ["chmi_alerts"]],
  ["weather_webcams", ["chmi_weather_webcams"]],
  ["flood", ["chmi_hydro", "gdacs_alerts"]],
  ["weather_wind_field", ["chmi_weather_stations"]],
  ["fire", ["chmi_alerts", "nasa_firms", "gdacs_alerts", "hzs_incidents"]],
  ["mobile_network", ["mobile_network_model"]],
  ["ground", ["osm_postgis"], ["hospital", "clinic", "doctors", "pharmacy"]],
  ["community_reports", ["community_context"], ["status_report"]]
] satisfies [string, string[], string[]?][];

type Row = Record<string, unknown>;
function row(v: unknown): Row {
  return v && typeof v === "object" && !Array.isArray(v) ? (v as Row) : {};
}
function clean(v: unknown) {
  return typeof v === "string" && v.length <= 512 && !/[\x00-\x1f<>\u202a-\u202e\u2066-\u2069]/u.test(v)
    ? v.trim()
    : "";
}
function timestamp(v: unknown) {
  return typeof v === "string" && /^\d{4}-\d\d-\d\dT\d\d:\d\d:\d\d(?:\.\d+)?(?:Z|[+-]\d\d:\d\d)$/u.test(v)
    ? Date.parse(v)
    : NaN;
}
function envelope(now: Date) {
  return { generatedAt: now.toISOString(), validUntil: new Date(+now + 60_000).toISOString() };
}
export function driverLayers(catalog: MapCatalogResponse, now: Date, allow = process.env.COP_DRIVER_LAYERS) {
  const enabled = new Set(
    allow === undefined ? driverIds.filter((_, i) => ![4, 12].includes(i)) : allow.split(",").map((x) => x.trim())
  );
  const layers = driverIds.flatMap((layerId, i) => {
    if (!enabled.has(layerId)) return [];
    const matches = catalog.layers.filter((l) => l.layerId === layerId);
    const layer = matches[0];
    const policy = policies[i]!;
    const provider = [5, 7, 9].includes(i) ? "sim.safety-data" : "sim.situation-data";
    if (
      matches.length !== 1 ||
      !layer ||
      !layer.enabled ||
      !layer.selectable ||
      layer.compatibilityOnly ||
      !["authenticated", "public"].includes(layer.audience) ||
      layer.disabledReason ||
      (layer.availability && layer.availability !== "available") ||
      !catalog.providers.some((p) => p.providerId === provider && p.status === "online")
    )
      return [];
    const q = layer.query;
    if (
      q.mode !== "bbox" ||
      q.providerId !== provider ||
      q.providerLayerIds?.length !== 1 ||
      q.providerLayerIds[0] !== policy[0] ||
      !q.providerSourceIds?.length ||
      !q.providerSourceIds.every((x) => policy[1].includes(x))
    )
      return [];
    const attribution = clean(layer.legal?.attribution);
    if (!attribution) return [];
    return [{ layerId, label: labels[i]!, attribution, defaultVisible: false }];
  });
  return { contractVersion: "cop-driver-layers-v1", ...envelope(now), layers };
}

type Position = [number, number];
type Geometry = { type: "Point" | "LineString" | "Polygon"; coordinates: Position | Position[] | Position[][] };
function point(p: unknown): p is Position {
  return (
    Array.isArray(p) &&
    p.length === 2 &&
    Number.isFinite(p[0]) &&
    Number.isFinite(p[1]) &&
    Math.abs(p[0]) <= 180 &&
    Math.abs(p[1]) <= 90
  );
}
function line(v: unknown): v is Position[] {
  return Array.isArray(v) && v.length >= 2 && v.length <= 50000 && v.every(point);
}
function ring(v: unknown): v is Position[] {
  return line(v) && v.length >= 4 && v[0]![0] === v.at(-1)![0] && v[0]![1] === v.at(-1)![1];
}
type Box = { west: number; south: number; east: number; north: number };
function measure(g: Geometry, box: Box) {
  const points =
    g.type === "Point"
      ? [g.coordinates as Position]
      : g.type === "Polygon"
        ? (g.coordinates as Position[][]).flat()
        : (g.coordinates as Position[]);
  let w = 180,
    s = 90,
    e = -180,
    n = -90;
  for (const [x, y] of points) {
    w = Math.min(x, w);
    e = Math.max(x, e);
    s = Math.min(y, s);
    n = Math.max(y, n);
  }
  return e < box.west || w > box.east || n < box.south || s > box.north ? 0 : points.length;
}
function shapes(g: Row): Geometry[] {
  const c = g.coordinates;
  if (g.type === "Point" && point(c)) return [{ type: "Point", coordinates: c }];
  if (g.type === "MultiLineString" && Array.isArray(c) && c.length <= 250 && c.every(line))
    return c.map((coordinates) => ({ type: "LineString", coordinates }));
  if (g.type === "LineString" && line(c)) return [{ type: "LineString", coordinates: c }];
  const parts = g.type === "Polygon" ? [c] : g.type === "MultiPolygon" && Array.isArray(c) ? c : [];
  if (parts.length > 250) return [];
  return parts.flatMap((rings): Geometry[] =>
    Array.isArray(rings) && rings.length && rings.every(ring) ? [{ type: "Polygon", coordinates: rings }] : []
  );
}
function metric(m: Row, k: string, unit: string) {
  const v = m[k];
  return typeof v === "number" && Number.isFinite(v) ? String(Math.round(v * 10) / 10) + " " + unit : "";
}
function project(i: number, p: Row, now: Date) {
  const [layer, sources, categories] = policies[i]!;
  const source = clean(p.sourceId);
  if (
    p.layer !== layer ||
    !sources.includes(source) ||
    (categories && !categories.includes(clean(p.category))) ||
    p.stale === true
  )
    return;
  const pp = row(p.providerProperties),
    m = row(p.metrics);
  if (i === 12 && (pp.moderationStatus !== "published" || pp.visibility !== "public")) return;
  const start = p.validFrom ?? p.effectiveAt;
  if (start != null && !(timestamp(start) <= +now)) return;
  const observed = timestamp(p.observedAt ?? p.updatedAt ?? start);
  const staticLayer = i === 10 || i === 11 || i === 6;
  if ((!staticLayer && !Number.isFinite(observed)) || observed > +now) return;
  const deadlines = [p.validUntil, p.expiresAt].filter((x) => x != null).map(timestamp);
  if (!staticLayer && !deadlines.length) return;
  if (source === "road_srti_lod") deadlines.push(observed + 7200000);
  const end = Math.min(+now + 60000, ...deadlines);
  if (!(end > +now)) return;
  let imagePath: string | undefined;
  let detail = clean(p.severity);
  if (i === 1) detail = metric(m, "averageSpeedKph", "km/h (provoz)");
  if (i === 8)
    detail = [metric(m, "windSpeedMps", "m/s"), metric(m, "windDirectionDeg", "° odkud")].filter(Boolean).join(", ");
  if (i === 10)
    detail = ["Model pokrytí", clean(pp.technology), metric(m, "estimatedSignalDbm", "dBm")]
      .filter(Boolean)
      .join(" · ");
  if (i === 7) detail = metric(p, "waterLevelCm", "cm") || metric(p, "discharge", "m³/s") || "Vodní stav";
  if (i === 9) detail = "Hlášení ze zdroje, bez potvrzení průjezdnosti";
  if (i === 3 || i === 4) {
    const raster = row(pp.raster),
      path = clean(raster.url);
    if (
      (i === 3 && p.category !== "weather_radar_precipitation_intensity") ||
      path.includes("..") ||
      raster.projection !== "EPSG:3857" ||
      raster.cleanRasterAvailable !== true ||
      !/^\/api\/v1\/weather-radar\/clean\/[\w-]+\/[\w-][\w.-]*(?:\?v=[\w.-]+)?$/u.test(path)
    )
      return;
    if (i === 4) {
      const valid = timestamp(raster.validTime);
      if (!(valid > +now && valid <= Math.min(...deadlines))) return;
      detail = "Předpověď pro " + new Date(valid).toISOString();
    }
    imagePath = "/api/v1/map/raster-overlay?url=" + encodeURIComponent(path);
  }
  if (i === 6) {
    const camera = row(pp.camera),
      path = clean(camera.snapshotUrl);
    detail = clean(camera.attribution) || "Poloha kamery";
    if (
      camera.redistributionAllowed === true &&
      camera.snapshotAvailable === true &&
      clean(camera.attribution) &&
      /^\/api\/v1\/weather-cameras\/[\w-]+\/snapshot(?:\?cameraId=[\w-]+)?$/u.test(path)
    )
      imagePath = "/api/v1/weather/webcam-proxy?url=" + encodeURIComponent(path);
  }
  const title = i === 12 ? "Moderované hlášení" : clean(p.headline) || clean(p.label) || labels[i]!;
  return {
    title,
    source,
    detail: detail || undefined,
    validUntil: new Date(end).toISOString(),
    observedAt: !staticLayer && Number.isFinite(observed) ? new Date(observed).toISOString() : undefined,
    imagePath
  };
}

export function driverFeatures(layer: MapCatalogLayer, box: Box, raw: readonly unknown[], now: Date, partial = false) {
  const i = driverIds.findIndex((id) => id === layer.layerId);
  const warnings = new Set<string>();
  const features: {
    type: "Feature";
    id: string;
    geometry: Geometry;
    properties: NonNullable<ReturnType<typeof project>>;
  }[] = [];
  if (partial) warnings.add("FILTERED");
  let remaining = 50000;
  let bytes = 4 * 1024 * 1024 - 1024; // leave room for the envelope and warnings
  if (raw.length >= 250) warnings.add("TRUNCATED");
  outer: for (const input of raw.slice(0, 250)) {
    const feature = row(input),
      p = row(feature.properties);
    const properties =
      i < 0 || i === 2 || feature.type !== "Feature" || !layer.query.providerSourceIds?.includes(clean(p.sourceId))
        ? undefined
        : project(i, p, now);
    const parts = properties ? shapes(row(feature.geometry)) : [];
    if (!properties || !parts.length) {
      warnings.add("FILTERED");
      continue;
    }
    for (const geometry of parts) {
      if (
        ([3, 4, 10].includes(i) && geometry.type !== "Polygon") ||
        (i === 1 && geometry.type !== "LineString") ||
        (i === 6 && geometry.type !== "Point")
      ) {
        warnings.add("FILTERED");
        continue;
      }
      const size = measure(geometry, box);
      if (!size) {
        warnings.add("FILTERED");
        continue;
      }
      if (size > remaining || features.length >= 250) {
        warnings.add("TRUNCATED");
        break outer;
      }
      const item = { type: "Feature" as const, id: String(features.length), geometry, properties };
      bytes -= Buffer.byteLength(JSON.stringify(item)) + 1;
      if (bytes < 0) {
        warnings.add("TRUNCATED");
        break outer;
      }
      remaining -= size;
      features.push(item);
    }
  }
  return {
    contractVersion: "cop-driver-features-v1",
    layerId: layer.layerId,
    ...envelope(now),
    type: "FeatureCollection",
    features,
    warnings: [...warnings]
  };
}
