import { readFileSync } from "node:fs";
import { afterEach, describe, expect, it, vi } from "vitest";
import { createPublicSituationAggregateSourceSystem } from "@cop/canonical-model";
import { validWinterRoute, winterLayerId, winterProviderLayerId, winterVersion } from "@cop/core/winter-roads";
import { buildServer } from "./server.js";
import { createSituationDataSourceConfigFromEnv, type SituationDataSource } from "./situation-data-source.js";
import { WinterRoads } from "./winter-roads.js";
import { safeRequestLog } from "./request-log.js";

const fixture = JSON.parse(
  readFileSync(new URL("../../../docs/api/examples/winter-map.synthetic.json", import.meta.url), "utf8")
);
const begin = Date.parse("2026-12-13T08:15:00Z");
const end = Date.parse("2026-12-13T09:00:00Z");
const now = () => new Date(begin);
const headers = { authorization: "Bearer dev-lab-token" };
const api = createSituationDataSourceConfigFromEnv({}).baseUrl;
const secret = "synthetic-winter-actor";
const bbox = { west: 14.405, south: 50.075, east: 14.438, north: 50.09 };
const path = "/api/v1/traffic/winter-maintenance";
const url = path + "?bbox=14.405,50.075,14.438,50.09";
function setup(enabled = true, base = api) {
  vi.stubEnv("COP_PUBLIC_READ_ENABLED", "true");
  vi.stubEnv("COP_WINTER_ROADS_ENABLED", String(enabled));
  vi.stubEnv("COP_ROUTING_PLANNING_SERVICE_TOKEN", secret);
  vi.stubEnv("COP_SITUATION_DATA_BASE_URL", base);
  vi.stubEnv("COP_ROUTING_BASE_URL", base);
  vi.stubEnv("COP_ROUTING_ENABLED", "true");
  vi.stubEnv("COP_SITUATION_DATA_ENABLED", "true");
  const source: SituationDataSource = {
    config: createSituationDataSourceConfigFromEnv(),
    sourceSystem: createPublicSituationAggregateSourceSystem(),
    fetchLayers: async () => [],
    fetchSources: async () => [],
    fetchCatalog: async () => ({
      providerId: "sim.situation-data",
      contractVersion: "provider-map-catalog-v1",
      sources: [],
      warnings: [],
      layers: [
        {
          label: "Zimní údržba",
          providerLayerId: winterProviderLayerId,
          recommendedCatalogLayerId: winterLayerId,
          sourceIds: ["winter_maintenance"],
          styleProfile: "winter-roads-v1",
          kind: "vector_features",
          role: "overlay",
          availability: "available",
          enabled: true,
          selectable: true,
          defaultVisible: false,
          audience: "authenticated",
          query: {
            mode: "bbox",
            providerId: "sim.situation-data",
            providerLayerIds: ["traffic"],
            providerSourceIds: ["winter_maintenance"]
          }
        },
        {
          label: "Dopravní situace",
          providerLayerId: "traffic",
          recommendedCatalogLayerId: "public.traffic",
          sourceIds: [],
          styleProfile: "traffic-v1",
          kind: "vector_features",
          role: "overlay",
          availability: "available",
          enabled: true,
          selectable: true,
          defaultVisible: false,
          audience: "public",
          query: { mode: "bbox", providerId: "sim.situation-data", providerLayerIds: ["traffic"] }
        }
      ]
    }),
    fetchFeatures: vi.fn(async () => ({ ...envelope(), summary: {}, sources: [] }))
  };
  return source;
}
function envelope() {
  return {
    ...structuredClone(fixture),
    contractVersion: "cop-situation-source-v1",
    generatedAt: now().toISOString(),
    query: { sources: ["winter_maintenance"], layers: ["traffic"], limit: 1500, bbox: { ...bbox } },
    source: { sourceId: "situation-data-api", sourceType: "PUBLIC_SITUATION_AGGREGATE" },
    sources: [{ sourceId: "winter_maintenance", enabled: true }],
    warnings: [] as string[]
  };
}
function section() {
  const area = structuredClone(fixture.features[0].properties.providerProperties.winterRoads);
  delete area.advisoryOnly;
  delete area.version;
  return {
    version: winterVersion,
    advisoryOnly: true,
    mapLayerId: winterProviderLayerId,
    status: "nearby_reports",
    truncated: false,
    notices: [{ ...area, distanceFromRouteM: 223 }]
  };
}
afterEach(() => {
  vi.unstubAllEnvs();
  vi.unstubAllGlobals();
  vi.restoreAllMocks();
});
describe("COP winter roads", () => {
  it("selects the dedicated hidden layer only for authenticated sessions with enabled source", async () => {
    const app = buildServer({ situationDataSource: setup(), now });
    vi.stubGlobal(
      "fetch",
      vi.fn(async () => Response.error())
    );
    try {
      for (const auth of [false, true]) {
        const result = await app.inject({ url: "/api/v1/map/catalog", headers: auth ? headers : {} });
        expect(result.statusCode).toBe(200);
        const catalog = result.json();
        expect(catalog.catalogVersion).toBe("map-catalog-v1");
        const layer = catalog.layers.find((l: { layerId: string }) => l.layerId === winterLayerId);
        if (!auth) expect(layer).toBeUndefined();
        else
          expect(layer).toMatchObject({
            audience: "authenticated",
            groupId: "transport",
            enabled: true,
            selectable: true,
            defaultVisible: false,
            styleProfile: "winter-roads-v1",
            query: { providerLayerIds: [winterProviderLayerId], maxFeatures: 1500 }
          });
      }
    } finally {
      await app.close();
    }
  });
  it.each([true, false])(
    "omits protected features from broad traffic even if SIM mixes them into a public reply (enabled=%s)",
    async (enabled) => {
      const source = setup(enabled);
      const app = buildServer({ situationDataSource: source, now });
      vi.stubGlobal(
        "fetch",
        vi.fn(async () => Response.error())
      );
      try {
        for (const auth of [false, true]) {
          const result = await app.inject({
            url: "/api/v1/map/query",
            method: "POST",
            headers: auth ? headers : {},
            body: { bbox: Object.values(bbox), layerIds: ["public.traffic", winterLayerId], limit: 20 }
          });
          expect(result.statusCode).toBe(200);
          const data = result.json();
          expect(data.query.layerIds).toEqual(["public.traffic"]);
          expect(data.situation.features).toEqual([]);
          expect(data.situation.sources).toEqual([]);
          expect(result.body).not.toContain("winter:ndic:synthetic");
          expect(result.body).not.toContain("winterRoads");
          expect(result.body).not.toContain(secret);
        }
        expect(source.fetchFeatures).toHaveBeenCalled();
      } finally {
        await app.close();
      }
    }
  );
  it("validates the SIM map, sends no caller token, and expires both features at the boundary", async () => {
    let time = begin;
    const app = buildServer({ situationDataSource: setup(), now: () => new Date(time) });
    const upstream = vi.fn(async (_url: URL, _init: RequestInit) =>
      Response.json({ ...envelope(), generatedAt: fixture.generatedAt })
    );
    vi.stubGlobal("fetch", upstream);
    try {
      expect((await app.inject({ url })).statusCode).toBe(401);
      for (const test of [
        path,
        url + "&limit=1",
        url + "&bbox=0,0,1,1",
        path + "?bbox=0,0,0,1",
        path + "?bbox=,0,1,2",
        path + "?bbox=-181,0,1,1"
      ]) {
        expect((await app.inject({ url: test, headers })).statusCode).toBe(400);
      }
      expect(upstream).not.toHaveBeenCalled();
      const response = await app.inject({ url, headers });
      expect(response.statusCode).toBe(200);
      expect(response.headers["cache-control"]).toContain("no-store");
      expect(response.json()).toEqual({
        contractVersion: "cop-winter-roads-v1",
        type: "FeatureCollection",
        generatedAt: fixture.generatedAt,
        features: fixture.features,
        warnings: []
      });
      expect(response.body).not.toContain(secret);
      const [target, init] = upstream.mock.calls[0]!;
      expect(target.origin + target.pathname).toBe(api + "/features");
      expect(Object.fromEntries(target.searchParams)).toEqual({
        source: "winter_maintenance",
        layers: "traffic",
        bbox: "14.405,50.075,14.438,50.09",
        limit: "1500"
      });
      expect(init.redirect).toBe("error");
      expect(new Headers(init.headers).get("authorization")).toBe("Bearer " + secret);
      expect(safeRequestLog({ method: "GET", url })).toEqual({ method: "GET", url: path });
      time = end;
      expect((await app.inject({ url, headers })).json()).toMatchObject({
        features: [],
        warnings: ["WINTER_DATA_FILTERED"]
      });
    } finally {
      await app.close();
    }
  });
  it.each([
    [false, api],
    [true, api + ".invalid"],
    [true, "http://internal.invalid:5020@outside.invalid/situation-data/api/v1"]
  ] as const)("never sends on disabled or changed origins %s %s", async (enabled, base) => {
    const app = buildServer({ situationDataSource: setup(enabled, base), now });
    const upstream = vi.fn();
    vi.stubGlobal("fetch", upstream);
    try {
      expect((await app.inject({ url, headers })).statusCode).toBe(503);
      expect(upstream).not.toHaveBeenCalled();
    } finally {
      await app.close();
    }
  });
  it("coalesces only matching in-flight reads, drops invalid features and redacts provider errors", async () => {
    const source = setup();
    const winter = WinterRoads.fromEnv()!;
    const raw = envelope();
    raw.features[0].properties.providerProperties.winterRoads.rawXml = "SECRET";
    raw.features[1].properties.providerProperties.other = "PRIVATE";
    raw.warnings.push("WINTER_VIEW_TRUNCATED", "internal");
    const fetch = vi
      .fn()
      .mockResolvedValueOnce(Response.json(raw))
      .mockResolvedValueOnce(Response.json({ ...raw, query: {} }))
      .mockResolvedValueOnce(Response.json({ error: "private" }, { status: 403 }));
    vi.stubGlobal("fetch", fetch);
    const [a, b] = await Promise.all([winter.read(bbox, source.config, now), winter.read(bbox, source.config, now)]);
    expect(fetch).toHaveBeenCalledTimes(1);
    expect(a).toEqual(b);
    expect(a.features).toEqual([fixture.features[1]]);
    expect(a.warnings).toEqual(["WINTER_VIEW_TRUNCATED", "WINTER_DATA_FILTERED"]);
    await expect(winter.read(bbox, source.config, now)).rejects.toThrow();
    const app = buildServer({ situationDataSource: source, now });
    try {
      const response = await app.inject({ url, headers });
      expect(response.statusCode).toBe(503);
      expect(response.json().error.code).toBe("WINTER_UNAVAILABLE");
      expect(response.body).not.toContain("private");
    } finally {
      await app.close();
    }
  });
  it.each(["route", "alternatives"])(
    "preserves each valid variant of %s and omits malformed context",
    async (operation) => {
      const app = buildServer({ situationDataSource: setup(), now });
      const primary = section(),
        second = { ...section(), status: "unavailable", notices: [] };
      const routes = [
        { routeId: "r1", durationSeconds: 123, winterRoads: primary },
        { routeId: "r2", winterRoads: second },
        { routeId: "r3", winterRoads: { ...section(), extra: true } }
      ];
      const upstream = vi.fn(async (_url: URL, _init: RequestInit) => Response.json({ routes, features: [] }));
      vi.stubGlobal("fetch", upstream);
      const payload = {
        profileId: "car",
        from: { lat: 50.08, lon: 14.42 },
        to: { lat: 50.081, lon: 14.421 },
        alternatives: 3
      };
      try {
        const result = await app.inject({ method: "POST", url: "/api/v1/routing/" + operation, headers, payload });
        expect(result.statusCode).toBe(200);
        expect(result.json().routes).toEqual([routes[0], routes[1], { routeId: "r3" }]);
        const [target, init] = upstream.mock.calls[0]!;
        expect(target.href).toBe(api + "/routing/alternatives");
        expect(new Headers(init.headers).get("authorization")).toBe("Bearer " + secret);
        expect(init.redirect).toBe("error");
        expect(result.body).not.toContain(secret);
      } finally {
        await app.close();
      }
    }
  );
  it("does not reclassify incomplete evidence as a clear road", () => {
    expect(validWinterRoute(section(), begin)).toBe(true);
    expect(validWinterRoute(section(), end)).toBe(false);
    expect(validWinterRoute({ ...section(), status: "no_nearby_reports" }, begin)).toBe(false);
    expect(
      validWinterRoute({ ...section(), notices: [{ ...section().notices[0], distanceFromRouteM: 5001 }] }, begin)
    ).toBe(false);
  });
  it("removes unsolicited winter metadata while the feature is off and never sends the service token", async () => {
    const app = buildServer({ situationDataSource: setup(false), now });
    const upstream = vi.fn(async (_url: URL, _init: RequestInit) =>
      Response.json({ routes: [{ routeId: "r", winterRoads: section() }], features: [] })
    );
    vi.stubGlobal("fetch", upstream);
    try {
      const response = await app.inject({
        method: "POST",
        url: "/api/v1/routing/route",
        headers,
        payload: { profileId: "car", from: { lat: 50.08, lon: 14.42 }, to: { lat: 50.081, lon: 14.421 } }
      });
      expect(response.statusCode).toBe(200);
      expect(response.json().routes).toEqual([{ routeId: "r" }]);
      expect(new Headers(upstream.mock.calls[0]![1].headers).has("authorization")).toBe(false);
      const catalog = await app.inject({ url: "/api/v1/map/catalog", headers });
      expect(catalog.body).not.toContain(winterLayerId);
    } finally {
      await app.close();
    }
  });
});
