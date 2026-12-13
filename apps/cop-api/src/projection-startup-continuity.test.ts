import { createHash, randomUUID } from "node:crypto";
import { afterEach, describe, expect, it, vi } from "vitest";
import { createCopObjectFromEvent, type CanonicalEventEnvelope } from "@cop/canonical-model";
import { buildServer } from "./server.js";
import { AccountErasureService, ACCOUNT_ERASURE_ADAPTER_IDS } from "./account-erasure.js";
import type { AccountErasureContinuity } from "./account-erasure-continuity.js";
import { MemoryMobilityStore } from "./mobility-store.js";
import type { TrackHistoryStore } from "./track-history-store.js";
import { withEventProvenance } from "./provenance.js";
import { AiContextIndex } from "./ai-context-index.js";
import { SafetyDataSourceAdapter } from "./safety-data-source.js";
import { MissionArenaSourceAdapter } from "./mission-arena-source.js";

const instant = Date.parse("2026-10-29T12:00:00Z");
afterEach(() => { vi.restoreAllMocks(); vi.unstubAllEnvs(); vi.unstubAllGlobals(); });
async function fixture(failAfterSlowRead: false | "outage" | "advanced" = false, largeProjection = false, lateSafety = false) {
  for (const [key, value] of Object.entries({ NODE_ENV: "test", COP_DATABASE_URL: "", COP_AUTH_MODE: "oidc",
    COP_OIDC_ISSUER: "https://synthetic-startup.invalid/realms/cop", COP_ALLOW_LAB_TOKEN: "false", COP_WEB_BFF_SESSION_ENABLED: "false",
    COP_ACCOUNT_ERASURE_ENABLED: "false", COP_ACCOUNT_SAFETY_GUARD_REQUIRED: "false", COP_FLIGHT_DATA_ENABLED: "false",
    COP_SITUATION_DATA_ENABLED: "false", COP_SAFETY_DATA_ENABLED: String(lateSafety), COP_SIM_SEARCH_DATA_ENABLED: "false", COP_TAK_GATEWAY_ENABLED: "false",
    COP_CSM_MESSAGING_ENABLED: "false", COP_AI_DEFAULT_PROVIDER: "mock", COP_AI_CONTEXT_INDEX_ENABLED: "true", COP_AI_SEMANTIC_RETRIEVAL_ENABLED: "false" })) vi.stubEnv(key, value);
  vi.stubGlobal("fetch", vi.fn(async () => { throw new Error("No network in synthetic cold-start test"); }));
  let clock = instant, unavailable = false, advanced = false;
  const now = () => new Date(clock), secret = "synthetic-startup-continuity-secret-more-than32", storeId = randomUUID();
  const store = new MemoryMobilityStore();
  await store.transact([], tx => tx.set("account-safety:store-identity-v1", { storeId }));
  const frontier = { sequence: 0, digest: "0".repeat(64) };
  const observations: number[] = [];
  const continuity: AccountErasureContinuity = {
    snapshot: async () => ({ contractVersion: "cop-erasure-replay-v1", applicationStoreId: storeId,
      configurationFingerprint: createHash("sha256").update("cop-account-erasure-config-v1\0").update(secret).digest("hex"), frontier, entries: [] }),
    assertCurrent: async () => {
      if (advanced) throw new Error("Synthetic advanced durable frontier");
      if (unavailable) throw new Error("Synthetic unavailable durable frontier");
      observations.push(clock); return { validUntil: new Date(clock + 5000).toISOString() };
    },
    publishFence: async () => { throw new Error("No fence writes in cold-start test"); }
  };
  const service = new AccountErasureService({ store, issuer: "https://synthetic-startup.invalid/realms/cop", identitySecret: secret,
    requiredAdapters: ACCOUNT_ERASURE_ADAPTER_IDS, adapters: [], accepted: false, expectedGuardStoreId: storeId,
    continuityRequired: true, continuity, now });
  const event: CanonicalEventEnvelope = { eventId: randomUUID(), correlationId: randomUUID(), contractVersion: "cop-ingest-v1", eventType: "track.updated",
    source: { sourceSystemId: "synthetic-public-source", adapterId: "synthetic", adapterVersion: "1" }, producerTimestamp: now().toISOString(), ingestTimestamp: now().toISOString(),
    classification: { level: "UNCLASSIFIED", releasability: ["CZ"], handlingCaveats: [] }, quality: { confidence: 1, sourceReliability: "UNKNOWN", informationCredibility: "UNKNOWN" },
    geo: { lat: 50, lon: 14 }, simulation: { synthetic: true }, payload: { objectId: randomUUID(), objectType: "AIRCRAFT", affiliation: "FRIEND", domain: "AIR", status: "ACTIVE" } };
  const object = withEventProvenance(createCopObjectFromEvent(event), event);
  const objects = largeProjection ? Array.from({ length: 204 }, () => ({ ...structuredClone(object), objectId: randomUUID(),
    attributes: { ...object.attributes, syntheticDescription: "s".repeat(6144) } })) : [object];
  const history: TrackHistoryStore = { name: "synthetic-persistent-port", init: vi.fn(async () => undefined), close: vi.fn(async () => undefined),
    loadCurrent: vi.fn(async () => objects), countCurrent: async () => objects.length, count: async () => 0,
    query: vi.fn(async () => { clock += 6000; unavailable = failAfterSlowRead === "outage"; advanced = failAfterSlowRead === "advanced"; return []; }),
    append: vi.fn(async () => { throw new Error("Unexpected DB write in hydration test"); }),
    upsertCurrent: vi.fn(async () => { throw new Error("Unexpected DB write in hydration test"); }),
    loadProjectionFences: async () => ({ resources: [], ownerHashes: [], subjectHashes: [], version: "synthetic-empty-frontier" }), projectionErasureReady: async () => true };
  const published = vi.spyOn(AiContextIndex.prototype, "replaceDocuments");
  const app = buildServer({ accountErasure: service, trackHistoryStore: history, now });
  const warmupWarning = vi.spyOn(app.log, "warn");
  return { app, service, history, objects, observations, published, warmupWarning, advance: () => { clock += 5001; },
    breakContinuity: (reason: "outage" | "advanced") => { unavailable = reason === "outage"; advanced = reason === "advanced"; } };
}

describe("public map catalog with a guarded Mission Arena projection", () => {
  async function catalog() {
    vi.stubEnv("COP_PUBLIC_READ_ENABLED", "true");
    vi.stubEnv("COP_MISSION_ARENA_ENABLED", "true");
    const f = await fixture();
    await f.app.ready();
    return f;
  }
  it.each([true,false])("checks a late safety catalog failure at write time (frontier available %s)", async available => {
    vi.stubEnv("COP_PUBLIC_READ_ENABLED","true");
    let expire = () => {};
    // The adapter captures its prototype methods in the constructor.
    const read=vi.spyOn(SafetyDataSourceAdapter.prototype,"fetchLayers").mockImplementation(async()=>{
      expire();
      throw new Error("Synthetic slow safety failure");
    });
    const f=await fixture(false,false,true);
    try {
      await f.app.ready();
      expire = () => { f.advance(); if(!available) f.breakContinuity("advanced"); };
      const result=await f.app.inject({url:"/api/v1/map/catalog"});
      expect(read).toHaveBeenCalledOnce();
      expect(result.statusCode).toBe(available?200:503);
      expect(f.service.cachedGuardReady()).toBe(available);
    } finally { await f.app.close(); }
  });
  it("renews an expired observation for the first anonymous catalog read after idle", async () => {
    const f = await catalog();
    try {
      f.advance();
      expect(f.service.cachedGuardReady()).toBe(false);
      const response = await f.app.inject({ url: "/api/v1/map/catalog" });
      expect(response.statusCode).toBe(200);
      expect(response.json().providers).toContainEqual(expect.objectContaining({ providerId: "csm.mission-arena", status: "online" }));
      expect(f.service.cachedGuardReady()).toBe(true);
      expect(f.history.upsertCurrent).not.toHaveBeenCalled();
    } finally { await f.app.close(); }
  });
  it("rechecks the guard if it expires during the catalog read", async () => {
    const f = await catalog();
    try {
      const original = MissionArenaSourceAdapter.prototype.fetchLayers;
      vi.spyOn(MissionArenaSourceAdapter.prototype, "fetchLayers").mockImplementationOnce(async function (this: MissionArenaSourceAdapter, date) {
        f.advance();
        return original.call(this, date);
      });
      expect((await f.app.inject({ url: "/api/v1/map/catalog" })).statusCode).toBe(200);
      expect(f.service.cachedGuardReady()).toBe(true);
    } finally { await f.app.close(); }
  });
  it.each(["outage", "advanced"] as const)("keeps the catalog closed on %s and the API process alive", async reason => {
    const f = await catalog();
    try {
      f.advance();
      f.breakContinuity(reason);
      const response = await f.app.inject({ url: "/api/v1/map/catalog" });
      expect(response.statusCode).toBe(503);
      expect(response.json().error.code).toBe("ERASURE_CONTINUITY_UNAVAILABLE");
      expect(response.json().layers).toBeUndefined();
      expect(f.service.cachedGuardReady()).toBe(false);
      expect((await f.app.inject({ url: "/health/live" })).statusCode).toBe(200);
    } finally { await f.app.close(); }
  });
  it.each([true, false])("renews before recording a slow map provider failure only with a current frontier (%s)", async available => {
    const f = await catalog();
    try {
      const read = vi.spyOn(MissionArenaSourceAdapter.prototype, "fetchFeatures").mockImplementationOnce(async () => {
        f.advance();
        if (!available) f.breakContinuity("advanced");
        throw new Error("Synthetic upstream failure");
      });
      const response = await f.app.inject({
        method: "POST", url: "/api/v1/map/query",
        body: { layerIds: ["presentation.mission_arena"], bbox: [14.4, 50.07, 14.45, 50.09], limit: 5 }
      });
      expect(read).toHaveBeenCalledTimes(1);
      expect(response.statusCode).toBe(available ? 200 : 503);
      expect(f.service.cachedGuardReady()).toBe(available);
      if (!available) expect(response.json().error.code).toBe("ERASURE_CONTINUITY_UNAVAILABLE");
    } finally { await f.app.close(); }
  });
});

describe("cold startup with durable erasure observation and slow track hydration", () => {
  it("admits a multi-record conflict batch over 1MiB without raising the per-record bound", async () => {
    const f = await fixture(false, true);
    expect(Buffer.byteLength(JSON.stringify({ objects: f.objects, historyItems: [] }))).toBeGreaterThan(1_048_576);
    expect(f.objects.every(object => Buffer.byteLength(JSON.stringify(object)) < 1_048_576)).toBe(true);
    try {
      await f.app.ready();
      expect(f.history.query).toHaveBeenCalled();
      expect(f.history.upsertCurrent).not.toHaveBeenCalled(); expect(f.history.append).not.toHaveBeenCalled();
      expect((await f.app.inject({ method: "GET", url: "/health/live" })).statusCode).toBe(200);
    } finally { await f.app.close(); }
  });
  it("renews the actual five-second observation after a slow persisted-history read", async () => {
    const f = await fixture();
    try {
      await f.app.ready();
      expect(f.history.query).toHaveBeenCalled();
      expect(f.observations.some(value => value >= instant + 6000)).toBe(true);
      expect(f.history.upsertCurrent).not.toHaveBeenCalled(); expect(f.history.append).not.toHaveBeenCalled();
      const response = await f.app.inject({ method: "GET", url: "/health/live" }); expect(response.statusCode).toBe(200);
      f.advance(); expect(f.service.cachedGuardReady()).toBe(false);
    } finally { await f.app.close(); }
  });
  it("does not adopt an advanced durable frontier after the slow read", async () => {
    const f = await fixture("advanced");
    try {
      // Optional index warmup is asynchronous in the deployed startup contract;
      // API readiness must not be confused with a positive durable admission.
      await f.app.ready();
      await vi.waitFor(() => expect(f.history.query).toHaveBeenCalled());
      await vi.waitFor(() => expect(f.warmupWarning).toHaveBeenCalledWith(expect.objectContaining({ component: "ai-context-index" }), expect.any(String)));
      await vi.waitFor(() => expect(f.service.cachedGuardReady()).toBe(false));
      expect(f.published).not.toHaveBeenCalled();
      await expect(f.service.refreshCachedGuard()).rejects.toMatchObject({ status: 503 });
      expect(f.history.upsertCurrent).not.toHaveBeenCalled(); expect(f.history.append).not.toHaveBeenCalled();
    } finally { await f.app.close(); }
  });
  it("keeps durable admission closed if optional warmup loses its observation after the slow read", async () => {
    const f = await fixture("outage");
    try {
      await f.app.ready();
      await vi.waitFor(() => expect(f.history.query).toHaveBeenCalled());
      await vi.waitFor(() => expect(f.warmupWarning).toHaveBeenCalledWith(expect.objectContaining({ component: "ai-context-index" }), expect.any(String)));
      await vi.waitFor(() => expect(f.service.cachedGuardReady()).toBe(false));
      expect(f.published).not.toHaveBeenCalled();
      await expect(f.service.refreshCachedGuard()).rejects.toMatchObject({ status: 503 });
      expect(f.history.upsertCurrent).not.toHaveBeenCalled(); expect(f.history.append).not.toHaveBeenCalled();
    } finally { await f.app.close(); }
  });
});
