import { readFileSync } from "node:fs";
import { describe, it, expect, vi, afterEach } from "vitest";
import { createPublicSituationAggregateSourceSystem } from "@cop/canonical-model";
import { buildServer } from "./server.js";
import { driverIds, driverLayers, driverFeatures } from "./driver-layers.js";
import { createSituationDataSourceConfigFromEnv, type SituationDataSource } from "./situation-data-source.js";
import type { MapCatalogLayer, MapCatalogResponse } from "./map-catalog.js";
import { safeRequestLog } from "./request-log.js";

const fixture = JSON.parse(
  readFileSync(new URL("../../../docs/api/examples/driver-layers.synthetic.json", import.meta.url), "utf8")
);
const date = new Date(fixture.catalog.generatedAt),
  box = { west: 14.405, south: 50.075, east: 14.438, north: 50.09 };
const sources = [
  "tpeg2",
  "tpeg2",
  "winter_maintenance",
  "chmi_weather_radar",
  "chmi_weather_radar",
  "chmi_alerts",
  "chmi_weather_webcams",
  "chmi_hydro",
  "chmi_weather_stations",
  "nasa_firms",
  "mobile_network_model",
  "osm_postgis",
  "community_context"
];
const names = [
  "traffic",
  "traffic",
  "traffic.winter_maintenance",
  "weather_radar_precipitation",
  "weather_radar_nowcast",
  "weather_alerts",
  "weather_webcams",
  "flood",
  "weather_wind_field",
  "fire",
  "mobile_network",
  "ground",
  "community_reports"
];
const layers = driverIds.map(
  (layerId, i) =>
    ({
      layerId,
      enabled: true,
      selectable: true,
      legal: { attribution: "Test" },
      audience: "public",
      query: {
        mode: "bbox",
        providerId: [5, 7, 9].includes(i) ? "sim.safety-data" : "sim.situation-data",
        providerLayerIds: [names[i]],
        providerSourceIds: [sources[i]]
      }
    }) as MapCatalogLayer
);
const catalog = {
  layers,
  providers: ["sim.situation-data", "sim.safety-data"].map((providerId) => ({ providerId, status: "online" }))
} as MapCatalogResponse;
function raw(i: number) {
  const item = fixture.responses.find((r: { layerId: string }) => r.layerId === driverIds[i]).features[0];
  return {
    type: "Feature",
    geometry: item.geometry,
    properties: {
      layer: names[i],
      sourceId: sources[i],
      category:
        (
          {
            0: "road_traffic_event",
            1: "road_traffic_flow",
            3: "weather_radar_precipitation_intensity",
            11: "hospital",
            12: "status_report"
          } as Record<number, string>
        )[i] ?? "example",
      observedAt: item.properties.observedAt,
      validUntil: item.properties.validUntil,
      metrics: { averageSpeedKph: 0 },
      providerProperties: {
        raster: {
          cleanRasterAvailable: true,
          url: "/api/v1/weather-radar/clean/demo/test.png",
          projection: "EPSG:3857",
          validTime: "2026-12-13T08:15:30Z"
        },
        visibility: "public",
        moderationStatus: "published"
      },
      privateNote: "must-not-leak"
    }
  };
}
afterEach(() => {
  vi.unstubAllEnvs();
  vi.unstubAllGlobals();
});
describe("driver overlays", () => {
  it("selects only the intersection of verified providers, switches and selectable layers", () => {
    expect(driverLayers(catalog, date, driverIds.join(",")).layers.map((x) => x.layerId)).toEqual([...driverIds]);
    expect(driverLayers(catalog, date, "").layers).toEqual([]);
    expect(driverLayers(catalog, date).layers).toHaveLength(11);
    expect(driverLayers({ ...catalog, providers: [] }, date).layers).toEqual([]);
    expect(driverLayers({ ...catalog, layers: layers.map((l) => ({ ...l, selectable: false })) }, date).layers).toEqual(
      []
    );
  });
  it.each(driverIds.filter((id) => id !== driverIds[2]))("projects %s and enforces expiry", (id) => {
    const i = driverIds.indexOf(id),
      layer = layers[i]!,
      item = raw(i),
      response = driverFeatures(layer, box, [item], date);
    expect(response.features).toHaveLength(1);
    expect(JSON.stringify(response)).not.toContain("must-not-leak");
    if (i === 1) expect(response.features[0]?.properties.detail).toContain("0 km/h");
    expect(driverFeatures(layer, box, [item], new Date(item.properties.validUntil)).features).toHaveLength(0);
    expect(
      driverFeatures(layer, box, [{ ...item, properties: { ...item.properties, stale: true } }], date).features
    ).toHaveLength(0);
  });
  it("rejects foreign rasters, unreviewed content, wrong categories and invalid geometry", () => {
    const r = raw(3);
    r.properties.providerProperties.raster.url = "https://invalid.example/file";
    const c = raw(12);
    c.properties.providerProperties.moderationStatus = "pending";
    const f = raw(1);
    f.properties.category = "road_traffic_event";
    for (const [i, item] of [
      [3, r],
      [12, c],
      [1, f],
      [0, { ...raw(0), geometry: { type: "Point", coordinates: [181, 0] } }]
    ] as const)
      expect(driverFeatures(layers[i]!, box, [item], date).features).toEqual([]);
  });
  it("splits coverage polygons and limits output", () => {
    const m = raw(10);
    m.geometry = { type: "MultiPolygon", coordinates: [m.geometry.coordinates, m.geometry.coordinates] };
    expect(driverFeatures(layers[10]!, box, [m], date).features).toHaveLength(2);
    const out = driverFeatures(layers[10]!, box, Array(251).fill(m), date);
    expect(out.features).toHaveLength(250);
    expect(out.warnings).toContain("TRUNCATED");
  });
  it("checks authentication, query, server disable and actual bounded provider read", async () => {
    vi.stubEnv("COP_PUBLIC_READ_ENABLED", "true");
    vi.stubEnv("COP_DRIVER_LAYERS", driverIds[1]);
    vi.stubEnv("COP_SITUATION_DATA_ENABLED", "true");
    vi.stubGlobal(
      "fetch",
      vi.fn(async () => Response.error())
    );
    const fetchFeatures = vi.fn(async () => ({
      features: [raw(1), raw(0)],
      sources: [],
      summary: {},
      warnings: [],
      generatedAt: date.toISOString()
    }));
    const source = {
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
            ...layers[1],
            label: "Flow",
            providerLayerId: "traffic.flow",
            recommendedCatalogLayerId: driverIds[1],
            sourceIds: ["tpeg2"],
            styleProfile: "road-traffic-flow-v1",
            kind: "vector_features",
            role: "overlay",
            availability: "available",
            defaultVisible: false
          }
        ]
      }),
      fetchFeatures
    } as unknown as SituationDataSource;
    const app = buildServer({ situationDataSource: source, now: () => date });
    const url = "/api/v1/map/driver-features?layerId=public.traffic.flow&bbox=14.405,50.075,14.438,50.09",
      headers = { authorization: "Bearer dev-lab-token" };
    try {
      expect(safeRequestLog({ url, method: "GET" }).url).toBe("/api/v1/map/driver-features");
      for (const u of [url, "/api/v1/map/driver-layers"]) expect((await app.inject({ url: u })).statusCode).toBe(401);
      for (const u of [url + "&source=tpeg2", url + "&bbox=x", url.replace("14.438", "24.438")])
        expect((await app.inject({ url: u, headers })).statusCode).toBe(400);
      expect(fetchFeatures).not.toHaveBeenCalled();
      const menu = await app.inject({ url: "/api/v1/map/driver-layers", headers });
      expect(menu.json().layers).toHaveLength(1);
      const result = await app.inject({ url, headers });
      expect(result.statusCode).toBe(200);
      expect(result.json().features).toHaveLength(1);
      expect(result.headers["cache-control"]).toContain("no-store");
      expect(fetchFeatures).toHaveBeenCalledWith(
        expect.objectContaining({ bbox: box, limit: 250, sources: ["tpeg2"] }),
        date
      );
      fetchFeatures.mockRejectedValueOnce(new Error("synthetic outage"));
      const failed = await app.inject({ url, headers });
      expect(failed.statusCode).toBe(503);
      expect(failed.body).not.toContain("synthetic outage");
      vi.stubEnv("COP_DRIVER_LAYERS", "");
      expect((await app.inject({ url, headers })).statusCode).toBe(403);
      expect(fetchFeatures).toHaveBeenCalledTimes(2);
    } finally {
      await app.close();
    }
  });
});
