import { describe, expect, it } from "vitest";
import type { RoutingRouteResponse } from "./cop-data";
import { createRerouteGate, guideFor, usableNavigationFix } from "./navigation-guidance";

const now = Date.parse("2026-12-13T00:00:00Z");
function fix(index: number, ms = 0) {
  return { lat: 50 + index / 1000, lon: 14, accuracyM: 8, updatedAt: new Date(now + ms).toISOString() };
}
function example(): RoutingRouteResponse {
  const routingDataset = { version: "test-1", builtAt: "2026-12-11T00:00:00Z" };
  const coordinates = [0, 1, 2, 3, 4].map((i) => [14, fix(i).lat] as [number, number]);
  return {
    warnings: [],
    features: [
      {
        type: "Feature",
        properties: { routeId: "other" },
        geometry: {
          type: "LineString",
          coordinates: [
            [13, 48],
            [14, 50]
          ]
        }
      },
      { type: "Feature", properties: { role: "primary" }, geometry: { type: "LineString", coordinates } }
    ],
    routes: [
      { rank: 2, routeId: "other", steps: [{ instruction: "Wrong route" }] },
      {
        rank: 1,
        routeId: "chosen",
        geometry: { type: "LineString", coordinates },
        steps: [
          { beginShapeIndex: 0, endShapeIndex: 1, instructionLocalized: { cs: "Jeďte na sever.", en: "Go north." } },
          { beginShapeIndex: 1, endShapeIndex: 3, instructionLocalized: { cs: "Odbočte vlevo." } },
          { beginShapeIndex: 3, endShapeIndex: 4, instructionLocalized: { cs: "Sjeďte z rampy." } },
          { beginShapeIndex: 4, endShapeIndex: 4, maneuverType: 4, instructionLocalized: { cs: "Dorazili jste." } }
        ],
        roadAttributes: {
          state: "ok",
          routingDataset,
          tunnels: {
            state: "known",
            routeId: "chosen",
            source: "valhalla_trace_attributes.edge.tunnel",
            routingDataset: { ...routingDataset },
            observedAt: routingDataset.builtAt,
            intervals: [{ beginShapeIndex: 1, endShapeIndex: 3, direction: "along_route" }]
          }
        }
      }
    ]
  };
}
describe("navigation on the displayed route", () => {
  it("uses the selected geometry, Czech turns and along-route distances without announcing arrival too early", () => {
    const response = example();
    const guide = guideFor(response)!;
    expect(guideFor(response)).toBe(guide);
    const start = guide.locate(fix(0));
    expect(start.instruction).toBe("Jeďte na sever.");
    const next = guide.locate(fix(0.5, 3000), start);
    expect(next.instruction).toBe("Odbočte vlevo.");
    expect(next.distanceToTurnM).toBeCloseTo(55.6, 0);
    const exit = guide.locate(fix(1.5, 6000), next);
    expect(exit.instruction).toBe("Sjeďte z rampy.");
    expect(exit.distanceToTurnM).toBeCloseTo(167, 0);
    expect(guide.locate(fix(3.4))).toMatchObject({ arrived: false, instruction: undefined });
    expect(guide.locate(fix(4)).arrived).toBe(true);
    expect(guide.locate({ ...fix(4), lon: 14.005 }).arrived).toBe(false);
  });
  it("accepts only exactly bound tunnel data and a precise fix in the half-open interval", () => {
    const guide = guideFor(example())!;
    expect([0.9, 1, 2, 3].map((i) => guide.locate(fix(i)).tunnel)).toEqual([false, true, true, false]);
    expect(guide.locate({ ...fix(2), accuracyM: 35 }).tunnel).toBe(false);
    for (const bad of ["dataset", "route", "bounds", "unknown", "direction", "coverage"]) {
      const response = example();
      const tunnels = response.routes[1]!.roadAttributes!.tunnels!;
      if (bad === "dataset") tunnels.routingDataset!.version = "old";
      if (bad === "route") tunnels.routeId = "other";
      if (bad === "bounds") tunnels.intervals[0]!.endShapeIndex = 5;
      if (bad === "unknown") tunnels.state = "unknown";
      if (bad === "direction") Object.assign(tunnels.intervals[0]!, { direction: "reverse" });
      if (bad === "coverage") Object.assign(response, { coverage: { routingDataset: { version: "other" } } });
      expect(guideFor(response)!.locate(fix(2)).tunnel, bad).toBe(false);
    }
  });
  it("rejects geometry drift, invalid points and mismatched step indices", () => {
    const response = example();
    response.features[1]!.geometry = {
      type: "LineString",
      coordinates: [
        [14, 50],
        [14, 51]
      ]
    };
    expect(guideFor(response)).toBeUndefined();
    const bad = example();
    const line = bad.features[1]!.geometry;
    if (line.type === "LineString") line.coordinates[2]![0] = NaN;
    expect(guideFor(bad)).toBeUndefined();
    const step = example();
    step.routes[1]!.steps![2]!.endShapeIndex = 9;
    expect(guideFor(step)!.locate(fix(1.5)).instruction).toBeUndefined();
  });
  it("stays on the current leg at a crossing and rematches after a GPS interruption", () => {
    const response = example();
    const feature = response.features[1]!;
    feature.geometry = {
      type: "LineString",
      coordinates: [
        [14, 50],
        [14, 50.002],
        [14, 50.006],
        [14.01, 50.006],
        [14.01, 50.001],
        [13.999, 50.001]
      ]
    };
    response.routes[1]!.geometry = feature.geometry;
    const guide = guideFor(response)!;
    const near = guide.locate({ ...fix(1), lon: 14.0004 });
    expect(near.nearestIndex).toBe(4);
    const crossing = guide.locate(fix(1, 1000), near);
    expect(crossing.nearestIndex).toBe(4);
    expect(guide.locate(fix(2, 24000), { ...crossing, signalLost: true }).nearestIndex).toBe(0);
  });
  it("does not rewalk the full shape for each successive location update", () => {
    const response = example();
    let reads = 0;
    const coordinates = new Proxy(
      Array.from({ length: 20000 }, (_, i) => [14, 50 + i / 100000] as [number, number]),
      {
        get(target, key) {
          reads++;
          return Reflect.get(target, key);
        }
      }
    );
    response.features[1]!.geometry = { type: "LineString", coordinates };
    response.routes[1]!.geometry = response.features[1]!.geometry;
    const guide = guideFor(response)!;
    const previous = guide.locate(fix(50));
    reads = 0;
    expect(guide.locate(fix(50.1, 1000), previous).nearestIndex).toBeGreaterThan(5000);
    expect(reads).toBeLessThan(1600);
  });
});
describe("position confidence and automatic recalculation", () => {
  it("rejects old, future and imprecise GPS", () => {
    expect(usableNavigationFix(fix(1), now, false)).toBe(true);
    expect(usableNavigationFix(fix(1, -15000), now, false)).toBe(false);
    expect(usableNavigationFix(fix(1, 5000), now, false)).toBe(false);
    expect(usableNavigationFix({ ...fix(1), accuracyM: 25 }, now, true)).toBe(false);
    expect(usableNavigationFix({ ...fix(1), accuracyM: 120 }, now, false)).toBe(false);
  });
  it("requires persistent, online deviation, with no automatic retry storm", () => {
    const gate = createRerouteGate();
    const sample = (seconds: number, off = 125, connected = true, accuracy = 10) =>
      gate.sample(now + 1000 * seconds, off, 90, accuracy, connected);
    expect([
      sample(0),
      sample(4),
      sample(8, 125, false),
      sample(12),
      sample(16, 125, true, 50),
      sample(20),
      sample(28),
      sample(28)
    ]).not.toContain(true);
    expect(sample(29)).toBe(true);
    expect([sample(30, 0), sample(32), sample(36), sample(40)]).not.toContain(true);
    expect([sample(90), sample(94), sample(98)]).toEqual([false, false, true]);
    expect([sample(180), sample(184), sample(188)]).not.toContain(true);
  });
});
