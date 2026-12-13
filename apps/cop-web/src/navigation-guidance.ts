import type { RoutingRoute, RoutingRouteResponse } from "./cop-data";
import type { UserLocation } from "./proximity-alerts";

type Point = [number, number];
type Turn = { at: number; instruction: string };
export interface NavigationProgress {
  arrived?: boolean;
  distanceToTurnM?: number;
  instruction?: string;
  lastFix?: number;
  nearestIndex?: number;
  offRouteM?: number;
  remainingDistanceM?: number;
  routeBearingDeg?: number;
  signalLost?: boolean;
  traveledDistanceM?: number;
  tunnel?: boolean;
}

export const signalTimeoutMs = 15_000;

export function usableNavigationFix(location: UserLocation, now: number, walking: boolean) {
  const age = now - Date.parse(location.updatedAt);
  const accuracy = location.accuracyM;
  return (
    age >= -1000 &&
    age < signalTimeoutMs &&
    typeof accuracy === "number" &&
    accuracy > 0 &&
    accuracy <= (walking ? 20 : 40)
  );
}

function line(value: unknown): Point[] | undefined {
  if (!Array.isArray(value) || value.length < 2) return;
  // Never drop or clamp individual points. That would move every subsequent shape index.
  if (
    value.every(
      (p) =>
        Array.isArray(p) &&
        Number.isFinite(p[0]) &&
        Number.isFinite(p[1]) &&
        Math.abs(p[0]) <= 180 &&
        Math.abs(p[1]) <= 90
    )
  )
    return value as Point[];
}

function sameShape(a: Point[], b: Point[]) {
  return a.length === b.length && a.every(([lon, lat], i) => b[i]![0] === lon && b[i]![1] === lat);
}

function primaryShape(response: RoutingRouteResponse, route: RoutingRoute) {
  const geometry = route.geometry as { type?: string; coordinates?: unknown } | undefined;
  const own = line(geometry?.coordinates ?? route.coordinates);
  if (geometry && (geometry.type !== "LineString" || !own)) return;
  const lines = response.features.filter((f) => f.geometry.type === "LineString");
  const identified = lines.filter((f) => route.routeId && f.properties?.routeId === route.routeId);
  const primary = lines.filter((f) => f.properties?.role === "primary" || f.properties?.rank === 1);
  const candidates = identified.length
    ? identified
    : primary.length
      ? primary
      : response.routes.length === 1
        ? lines
        : [];
  if (candidates.length > 1) return;
  const feature = candidates[0];
  if (!feature) return own;
  if (feature.properties?.routeId && feature.properties.routeId !== route.routeId) return;
  const shape = line(feature.geometry.coordinates);
  if (!shape || (own && !sameShape(shape, own))) return;
  return shape;
}

function turnsForRoute(route: RoutingRoute, distances: Float64Array) {
  const turns: Turn[] = [];
  const steps = [route.steps, route.maneuvers, route.instructions].find((s) => Array.isArray(s) && s.length);
  if (!Array.isArray(steps)) return turns;
  let last = -1;
  for (const step of steps) {
    if (!step || typeof step !== "object") return [];
    const begin = step.beginShapeIndex ?? (steps.length === 1 ? 0 : undefined);
    const end = step.endShapeIndex ?? begin;
    if (
      !Number.isInteger(begin) ||
      begin < 0 ||
      begin < last ||
      !Number.isInteger(end) ||
      end < begin ||
      end >= distances.length
    )
      return [];
    last = begin;
    // The final instruction describes arrival, which is independently checked against the GPS fix.
    if (begin === distances.length - 1 || [4, 5, 6].includes(step.maneuverType)) continue;
    const instruction = [
      step.instructionLocalized?.cs,
      step.instructionLocalized?.["cs-CZ"],
      step.instruction,
      step.text,
      step.message,
      step.instructionLocalized?.en,
      step.name
    ].find((text) => typeof text === "string" && text.trim());
    if (instruction) turns.push({ at: distances[begin]!, instruction: instruction.trim() });
  }
  return turns;
}

function tunnelIntervals(route: RoutingRoute, response: RoutingRouteResponse, size: number) {
  const road = route.roadAttributes;
  const tunnels = road?.tunnels;
  const dataset = road?.routingDataset;
  const coverage = (response as { coverage?: { routingDataset?: { version?: string; builtAt?: string } } }).coverage
    ?.routingDataset;
  if (
    !road ||
    !["ok", "partial"].includes(road.state) ||
    tunnels?.state !== "known" ||
    tunnels.source !== "valhalla_trace_attributes.edge.tunnel" ||
    !route.routeId ||
    tunnels.routeId !== route.routeId ||
    !dataset?.version ||
    !dataset.builtAt ||
    dataset.version !== tunnels.routingDataset?.version ||
    dataset.builtAt !== tunnels.routingDataset.builtAt ||
    (coverage && (coverage.version !== dataset.version || coverage.builtAt !== dataset.builtAt)) ||
    !Array.isArray(tunnels.intervals)
  )
    return [];
  let lastEnd = 0;
  for (const interval of tunnels.intervals) {
    if (!interval || interval.direction !== "along_route") return [];
    const { beginShapeIndex: start, endShapeIndex: end } = interval;
    if (!Number.isInteger(start) || !Number.isInteger(end) || start < lastEnd || end <= start || end >= size) return [];
    lastEnd = end;
  }
  return tunnels.intervals;
}

function createGuide(response: RoutingRouteResponse) {
  const route = response.routes.find((item) => item.rank === 1) ?? response.routes[0];
  if (!route) return;
  const shape = primaryShape(response, route);
  if (!shape) return;
  const coordinates = shape;
  const distances = new Float64Array(coordinates.length);
  for (let i = 1; i < coordinates.length; i++) {
    const [lon, lat] = coordinates[i - 1]!;
    const [x, y] = coordinates[i]!;
    const scale = Math.cos(((lat + y) * Math.PI) / 360);
    distances[i] = distances[i - 1]! + Math.hypot((x - lon) * scale, y - lat) * 111_195;
  }
  const total = distances[distances.length - 1]!;
  if (!(total > 0)) return;
  const turns = turnsForRoute(route, distances);
  const tunnels = tunnelIntervals(route, response, coordinates.length);

  function locate(location: UserLocation, previous?: NavigationProgress): NavigationProgress {
    const scale = Math.cos((location.lat * Math.PI) / 180) * 111_195;
    const time = Date.parse(location.updatedAt);
    const elapsed = (time - (previous?.lastFix ?? 0)) / 1000;
    const prior = previous?.traveledDistanceM;
    let best = Infinity;
    let nearestIndex = 0;
    let traveled = 0;
    let bearing = 0;
    const scan = (from: number, to: number) => {
      for (let i = from; i < to; i++) {
        const [lon, lat] = coordinates[i]!;
        const [x, y] = coordinates[i + 1]!;
        const dx = (x - lon) * scale,
          dy = (y - lat) * 111_195;
        const length2 = dx * dx + dy * dy;
        if (!length2) continue;
        const ax = (lon - location.lon) * scale,
          ay = (lat - location.lat) * 111_195;
        const fraction = Math.max(0, Math.min(1, -(ax * dx + ay * dy) / length2));
        const d2 = (ax + dx * fraction) ** 2 + (ay + dy * fraction) ** 2;
        if (d2 >= best) continue;
        best = d2;
        nearestIndex = i;
        traveled = distances[i]! + (distances[i + 1]! - distances[i]!) * fraction;
        bearing = ((Math.atan2(dx, dy) * 180) / Math.PI + 360) % 360;
      }
    };
    // Search a continuous local stretch first, so an overpass does not advance to a remote leg.
    if (
      prior !== undefined &&
      previous?.nearestIndex !== undefined &&
      elapsed >= 0 &&
      elapsed <= 15 &&
      !previous.signalLost
    ) {
      let start = previous.nearestIndex,
        end = start + 1;
      const reach = 75 + 65 * elapsed;
      while (start > 0 && distances[start]! > prior - reach) start--;
      while (end < coordinates.length - 1 && distances[end]! < prior + reach) end++;
      scan(start, end);
    }
    if (best > 40 ** 2) scan(0, coordinates.length - 1);
    const offRouteM = Math.sqrt(best);
    const remaining = Math.max(0, total - traveled);
    const [x, y] = coordinates[coordinates.length - 1]!;
    const arrived = remaining <= 35 && Math.hypot((x - location.lon) * scale, (y - location.lat) * 111_195) <= 35;
    const turn = turns.find((t) => t.at >= traveled - 6);
    return {
      arrived,
      distanceToTurnM: turn ? Math.max(0, turn.at - traveled) : undefined,
      instruction: turn?.instruction,
      lastFix: time,
      nearestIndex,
      offRouteM,
      remainingDistanceM: remaining + offRouteM,
      routeBearingDeg: bearing,
      traveledDistanceM: traveled,
      tunnel:
        offRouteM <= 20 &&
        (location.accuracyM ?? Infinity) <= 25 &&
        tunnels.some((t) => traveled >= distances[t.beginShapeIndex]! && traveled < distances[t.endShapeIndex]!)
    };
  }
  return { coordinates, locate };
}

const guides = new WeakMap<RoutingRouteResponse, ReturnType<typeof createGuide>>();
export function guideFor(response: RoutingRouteResponse) {
  if (!guides.has(response)) guides.set(response, createGuide(response));
  return guides.get(response);
}

// A single excursion can trigger at most one automatic request, even on a failed response.
export function createRerouteGate() {
  let first = 0,
    last = 0,
    count = 0,
    blockedUntil = 0;
  let attempted = false;
  const reset = () => {
    count = first = last = 0;
  };
  return {
    reset,
    sample(time: number, offset: number, threshold: number, accuracy: number, allowed: boolean) {
      if (offset < threshold / 2) attempted = false;
      if (!allowed || attempted || time < blockedUntil || offset <= threshold + accuracy || accuracy > 25) {
        reset();
        return false;
      }
      if (time <= last) return false;
      if (time - last > 10_000) reset();
      if (!count) first = time;
      last = time;
      if (++count < 3 || time - first < 8000) return false;
      attempted = true;
      blockedUntil = time + 60_000;
      reset();
      return true;
    }
  };
}
