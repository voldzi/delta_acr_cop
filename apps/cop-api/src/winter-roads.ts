import {
  readWinterFeature,
  record,
  winterLayerId,
  winterProviderLayerId,
  winterTime,
  winterWarnings,
  type WinterCollection,
  type WinterWarning
} from "@cop/core/winter-roads";
import type { FastifyInstance } from "fastify";
import { actorFromRequest } from "./security.js";
import { correlationIdFrom, sendError } from "./errors.js";
import { fetchWinterMap, defaultSituationBaseUrl, type SituationDataSourceConfig } from "./situation-data-source.js";
import type { ProviderMapCatalog } from "./provider-map-catalog.js";

const trustedBase = defaultSituationBaseUrl();
const winterSource = "winter_maintenance";
const limit = 1500;
type Box = { west: number; south: number; east: number; north: number };

export function winterAdvertised(catalog: ProviderMapCatalog | undefined) {
  return (
    catalog?.providerId === "sim.situation-data" &&
    catalog.layers.some(
      (l) =>
        l.recommendedCatalogLayerId === winterLayerId &&
        l.providerLayerId === winterProviderLayerId &&
        l.styleProfile === "winter-roads-v1" &&
        l.audience === "authenticated" &&
        l.enabled === true &&
        l.availability !== "disabled" &&
        l.selectable === true &&
        l.defaultVisible === false &&
        l.sourceIds?.length === 1 &&
        l.sourceIds[0] === winterSource
    )
  );
}
export function parseBox(query: unknown): Box | undefined {
  if (!record(query) || Object.keys(query).length !== 1 || typeof query.bbox !== "string" || query.bbox.length > 116)
    return;
  const parts = query.bbox.split(",");
  if (parts.length !== 4 || !parts.every((p) => /^-?\d{1,3}(?:\.\d{1,20})?$/u.test(p))) return;
  const [west, south, east, north] = parts.map(Number) as [number, number, number, number];
  if (west < -180 || south < -90 || east > 180 || north > 90 || west >= east || south >= north) return;
  return { west, south, east, north };
}
function unwrap(x: unknown, box: Box, now: number): WinterCollection {
  if (
    !record(x) ||
    x.contractVersion !== "cop-situation-source-v1" ||
    x.type !== "FeatureCollection" ||
    !record(x.source) ||
    x.source.sourceId !== "situation-data-api" ||
    x.source.sourceType !== "PUBLIC_SITUATION_AGGREGATE" ||
    !record(x.query) ||
    !record(x.query.bbox) ||
    x.query.limit !== limit ||
    !Array.isArray(x.query.sources) ||
    x.query.sources.length !== 1 ||
    x.query.sources[0] !== winterSource ||
    !Array.isArray(x.query.layers) ||
    x.query.layers.length !== 1 ||
    x.query.layers[0] !== "traffic" ||
    !Array.isArray(x.sources) ||
    x.sources.length !== 1 ||
    x.sources[0]?.sourceId !== winterSource ||
    x.sources[0]?.enabled !== true ||
    !Array.isArray(x.features) ||
    x.features.length > limit ||
    !Array.isArray(x.warnings) ||
    typeof x.generatedAt !== "string" ||
    !(winterTime(x.generatedAt) <= now + 60000)
  )
    throw new Error("Invalid winter response");
  const bbox = x.query.bbox;
  if (Object.entries(box).some(([k, v]) => v !== bbox[k])) throw new Error("Wrong window");
  const warnings = new Set<WinterWarning>();
  for (const warning of x.warnings) warnings.add(winterWarnings.find((w) => w === warning) ?? "WINTER_DATA_FILTERED");
  const features: WinterCollection["features"] = [];
  const ids = new Set<string>();
  let vertices = 0;
  for (const raw of x.features) {
    const f = readWinterFeature(raw, now);
    if (!f || ids.has(f.id)) {
      warnings.add("WINTER_DATA_FILTERED");
      continue;
    }
    const g = f.geometry;
    vertices += g.type === "Point" ? 1 : g.coordinates.length;
    if (vertices > 50000) {
      warnings.add("WINTER_VIEW_TRUNCATED");
      break;
    }
    if (g.type === "Point") {
      const [lon, lat] = g.coordinates;
      if (
        lon < box.west ||
        lon > box.east ||
        lat < box.south ||
        lat > box.north ||
        warnings.has("NDIC_WINTER_NOT_CONFIGURED")
      ) {
        warnings.add("WINTER_DATA_FILTERED");
        continue;
      }
    } else {
      if (
        g.coordinates.every(([x]) => x < box.west) ||
        g.coordinates.every(([x]) => x > box.east) ||
        g.coordinates.every(([, y]) => y < box.south) ||
        g.coordinates.every(([, y]) => y > box.north)
      ) {
        warnings.add("WINTER_DATA_FILTERED");
        continue;
      }
    }
    ids.add(f.id);
    features.push(f);
  }
  return {
    type: "FeatureCollection",
    contractVersion: "cop-winter-roads-v1",
    generatedAt: x.generatedAt,
    features,
    warnings: [...warnings]
  };
}

// The credential is never a config property, part of a URL, a cache key or an error.
export class WinterRoads {
  readonly #bearer: string;
  readonly #pending = new Map<string, Promise<unknown>>();
  private constructor(token: string) {
    this.#bearer = "Bearer " + token;
  }
  static fromEnv(env: Record<string, string | undefined> = process.env): WinterRoads | undefined {
    const token = env.COP_ROUTING_PLANNING_SERVICE_TOKEN;
    if (env.COP_WINTER_ROADS_ENABLED !== "true" || !token || token.length > 8192 || !/^[\x21-\x7e]+$/u.test(token))
      return;
    return new WinterRoads(token);
  }
  accepts(base: string) {
    return base === trustedBase;
  }
  routeHeaders(url: URL) {
    if (url.href !== trustedBase + "/routing/alternatives" && url.href !== trustedBase + "/routing/route")
      throw new Error("Unexpected winter route origin");
    return { Authorization: this.#bearer };
  }
  async read(box: Box, config: SituationDataSourceConfig, now: () => Date): Promise<WinterCollection> {
    if (!config.enabled || !this.accepts(config.baseUrl)) throw new Error("Unavailable");
    const key = [box.west, box.south, box.east, box.north].join(",");
    let result = this.#pending.get(key);
    if (!result) {
      if (this.#pending.size >= 8) throw new Error("Busy");
      const url = new URL(trustedBase + "/features");
      url.search = new URLSearchParams({
        source: winterSource,
        layers: "traffic",
        bbox: key,
        limit: String(limit)
      }).toString();
      result = fetchWinterMap(url, config, now(), this.#bearer).finally(() => this.#pending.delete(key));
      this.#pending.set(key, result);
    }
    const raw = await result;
    return unwrap(raw, box, now().getTime());
  }
}

export function registerWinterRoads(
  app: FastifyInstance,
  winter: WinterRoads | undefined,
  config: SituationDataSourceConfig | undefined,
  now: () => Date
) {
  app.get("/api/v1/traffic/winter-maintenance", async (request, reply) => {
    reply.header("Cache-Control", "private, no-store");
    const id = correlationIdFrom(request.headers["x-correlation-id"]);
    if (!actorFromRequest(request)) return sendError(reply, 401, "UNAUTHORIZED", "Authentication required.", id);
    const box = parseBox(request.query);
    if (!box)
      return sendError(reply, 400, "VALIDATION_ERROR", "Expected only bbox=west,south,east,north in WGS84.", id);
    if (winter && config) {
      try {
        return await winter.read(box, config, now);
      } catch {
        /* No upstream error text, token, caller or map window in logs. */
      }
    }
    return sendError(reply, 503, "WINTER_UNAVAILABLE", "Winter road information unavailable.", id);
  });
}
