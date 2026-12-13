// @vitest-environment jsdom

import { act, cleanup, fireEvent, render, screen, waitFor, within } from "@testing-library/react";
import React from "react";
import { afterEach, describe, expect, it, vi } from "vitest";
import {
  encodeChatCenterLocation,
  encodeChatSelect,
  encodeChatSummary,
  encodeChatVoiceCall,
  encodeChatVoiceCallCommand
} from "@cop/messaging/bridge";
import {
  App,
  buildPriorityAlertSummary,
  buildSituationMapRequestGroups,
  buildStableSituationQueryBounds,
  firstUnreadChatSummaryRoom,
  formatWeatherStationAttribution,
  hostIncomingChatVoiceCall,
  hostKeepsEmbeddedMediaEngineActive,
  hostMessagingSurfaceForNativeCall,
  hostNativeChatVoiceCall,
  hostUnreadCountFromChatSummary,
  hostUsableChatSummary,
  hostVisibleChatVoiceCall,
  mapBoundsContainedBy,
  notificationEnableAvailable,
  showHostIncomingVoiceCallNotification,
  pwaVoiceCallUpdateFromServiceWorkerMessage
} from "./main";
import { writeCopOfflineSnapshot } from "./pwa-offline";
import { defaultMapCenter } from "./user-preferences";
import { readWatchedSafetyLocation, writeWatchedSafetyLocation } from "./watched-safety-location";

const initialMatchMedia = window.matchMedia;
const initialGeolocation = navigator.geolocation;
const initialVisibilityState = document.visibilityState;
const mapHost = vi.hoisted(() => ({ element: "div" as "div" | (() => never) }));

vi.mock("./CopMap", async () => {
  const React = await import("react");
  return {
    CopMap: ({
      autoFit,
      emptyMessage,
      emergencyRoute,
      emergencyRouteMessage,
      emergencyRouteStatus,
      focusView,
      focusViewRequest,
      focusUserLocationRequest,
      initialView,
      mapLayerLabel,
      mapInteractionSuspended,
      objects,
      onActivateEmergencyRoute,
      onRequestIsochroneFromPoint,
      onRequestNearestAccessToPoint,
      onRequestRouteToPoint,
      onRequestUserLocation,
      onSelectObject,
      onSelectEmergencyRoute,
      onStartNavigationToPoint,
      onUserLocationFollowChange,
      onUserMapInteraction,
      onViewChange,
      selectedSituationFeatureId,
      situationFeatures,
      userLocation,
      userLocationStatus,
      userLocationRequestPending,
      userLocationFollowEnabled
    }: {
      autoFit?: boolean;
      emptyMessage: string | null;
      emergencyRoute?: { features?: unknown[]; routes?: Array<{ routeId?: string }> } | null;
      emergencyRouteMessage?: string | null;
      emergencyRouteStatus?: string;
      focusView?: { center: [number, number]; zoom?: number };
      focusViewRequest?: number;
      focusUserLocationRequest?: number;
      initialView?: { center: [number, number]; zoom?: number };
      mapLayerLabel?: string;
      mapInteractionSuspended?: boolean;
      objects: Array<{ objectId: string }>;
      onActivateEmergencyRoute?: (routeId: string) => void;
      onRequestIsochroneFromPoint?: (target: { label?: string; lat: number; lon: number }) => void;
      onRequestNearestAccessToPoint?: (target: { label?: string; lat: number; lon: number }) => void;
      onRequestRouteToPoint?: (
        target: { label?: string; lat: number; lon: number },
        profile?:
          "car" | "emergency_vehicle" | "evacuation_walking" | "large_emergency_vehicle" | "offroad_4x4" | "walking"
      ) => void;
      onRequestUserLocation?: () => void;
      onSelectObject?: (object: { objectId: string }) => void;
      onSelectEmergencyRoute?: (info: {
        canActivate?: boolean;
        card: {
          compactSubtitle: string;
          detailRows?: Array<{ label: string; value: string }>;
          eyebrow: string;
          key: string;
          metaItems: string[];
          subtitle: string;
          title: string;
        };
        coordinate: [number, number];
        routeId?: string;
      }) => void;
      onStartNavigationToPoint?: (
        target: { label?: string; lat: number; lon: number },
        profile?:
          "car" | "emergency_vehicle" | "evacuation_walking" | "large_emergency_vehicle" | "offroad_4x4" | "walking"
      ) => void;
      onUserLocationFollowChange?: (value: boolean) => void;
      onUserMapInteraction?: () => void;
      onViewChange?: (view: { bearing?: number; center: [number, number]; pitch?: number; zoom?: number }) => void;
      selectedSituationFeatureId?: string;
      situationFeatures?: { features?: Array<{ properties?: { featureId?: string; label?: string } }> };
      userLocation?: { lat: number; lon: number } | null;
      userLocationStatus?: string;
      userLocationRequestPending?: boolean;
      userLocationFollowEnabled?: boolean;
    }) =>
      React.createElement(
        mapHost.element,
        {
          "data-auto-fit": String(Boolean(autoFit)),
          "data-focus-center": focusView ? `${focusView.center[0].toFixed(5)},${focusView.center[1].toFixed(5)}` : "",
          "data-focus-user-location-request": String(focusUserLocationRequest ?? 0),
          "data-focus-view-request": String(focusViewRequest ?? 0),
          "data-initial-center": initialView
            ? `${initialView.center[0].toFixed(5)},${initialView.center[1].toFixed(5)}`
            : "",
          "data-map-layer-label": mapLayerLabel ?? "",
          "data-emergency-route-features": String(emergencyRoute?.features?.length ?? 0),
          "data-emergency-route-message": emergencyRouteMessage ?? "",
          "data-emergency-route-status": emergencyRouteStatus ?? "idle",
          "data-user-location": userLocation ? `${userLocation.lon.toFixed(5)},${userLocation.lat.toFixed(5)}` : "",
          "data-user-location-status": userLocationStatus ?? "",
          "data-user-location-pending": String(Boolean(userLocationRequestPending)),
          "data-user-location-follow-enabled": String(Boolean(userLocationFollowEnabled)),
          "data-map-interaction-suspended": String(Boolean(mapInteractionSuspended)),
          "data-selected-situation-feature-id": selectedSituationFeatureId ?? "",
          "data-testid": "cop-map"
        },
        objects.length === 0 && emptyMessage
          ? React.createElement("span", null, emptyMessage)
          : [
              ...objects.map((object) =>
                React.createElement(
                  "button",
                  {
                    "data-testid": `map-select-object-${object.objectId}`,
                    key: object.objectId,
                    onClick: () => onSelectObject?.(object),
                    type: "button"
                  },
                  object.objectId
                )
              ),
              onStartNavigationToPoint
                ? React.createElement(
                    "button",
                    {
                      "data-testid": "map-start-navigation",
                      key: "map-start-navigation",
                      onClick: () =>
                        onStartNavigationToPoint({
                          label: "GROUND_UNIT-1",
                          lat: 50.15077,
                          lon: 17.37303
                        }),
                      type: "button"
                    },
                    "Navigovat z mapy"
                  )
                : null,
              onRequestRouteToPoint
                ? React.createElement(
                    "button",
                    {
                      "data-testid": "map-request-route-walking",
                      key: "map-request-route-walking",
                      onClick: () =>
                        onRequestRouteToPoint(
                          {
                            label: "GROUND_UNIT-1",
                            lat: 50.15077,
                            lon: 17.37303
                          },
                          "walking"
                        ),
                      type: "button"
                    },
                    "Trasa pěšky"
                  )
                : null,
              onRequestNearestAccessToPoint
                ? React.createElement(
                    "button",
                    {
                      "data-testid": "map-request-nearest-access",
                      key: "map-request-nearest-access",
                      onClick: () =>
                        onRequestNearestAccessToPoint({
                          label: "GROUND_UNIT-1",
                          lat: 50.15077,
                          lon: 17.37303
                        }),
                      type: "button"
                    },
                    "Nejbližší přístup"
                  )
                : null,
              onRequestIsochroneFromPoint
                ? React.createElement(
                    "button",
                    {
                      "data-testid": "map-request-isochrone",
                      key: "map-request-isochrone",
                      onClick: () =>
                        onRequestIsochroneFromPoint({
                          label: "GROUND_UNIT-1",
                          lat: 50.15077,
                          lon: 17.37303
                        }),
                      type: "button"
                    },
                    "Dosah 15 min"
                  )
                : null,
              onActivateEmergencyRoute && emergencyRoute?.routes?.[1]?.routeId
                ? React.createElement(
                    "button",
                    {
                      "data-testid": "map-activate-alt-route",
                      key: "map-activate-alt-route",
                      onClick: () => onActivateEmergencyRoute(emergencyRoute.routes![1]!.routeId!),
                      type: "button"
                    },
                    "Použít alternativu"
                  )
                : null,
              onSelectEmergencyRoute
                ? React.createElement(
                    "button",
                    {
                      "data-testid": "map-select-route",
                      key: "map-select-route",
                      onClick: () =>
                        onSelectEmergencyRoute({
                          canActivate: true,
                          card: {
                            compactSubtitle: "Alternativní trasa · 6.2 km · ETA 6 min",
                            detailRows: [
                              { label: "Délka", value: "6.2 km" },
                              { label: "ETA", value: "6 min" },
                              { label: "Role", value: "Alternativní trasa" },
                              { label: "Kvalita", value: "osm_graph · 74 %" }
                            ],
                            eyebrow: "SIM routing",
                            key: "route:alt-2",
                            metaItems: ["Alternativní trasa", "rank 2"],
                            subtitle: "Alternativní trasa · 6.2 km · ETA 6 min · lze přepnout",
                            title: "Alternativa 2"
                          },
                          coordinate: [14.31106, 50.06866],
                          routeId: "alt-2"
                        }),
                      type: "button"
                    },
                    "Vybrat trasu"
                  )
                : null,
              onRequestUserLocation
                ? React.createElement(
                    "button",
                    {
                      "data-testid": "map-request-user-location",
                      key: "map-request-user-location",
                      onClick: () => onRequestUserLocation(),
                      type: "button"
                    },
                    "Přejít na moji polohu"
                  )
                : null,
              onUserLocationFollowChange
                ? React.createElement(
                    "button",
                    {
                      "data-testid": "map-follow-user-location",
                      key: "map-follow-user-location",
                      onClick: () => onUserLocationFollowChange(!userLocationFollowEnabled),
                      type: "button"
                    },
                    "Sledovat moji polohu"
                  )
                : null,
              onViewChange
                ? React.createElement(
                    "button",
                    {
                      "data-testid": "map-simulate-user-pan",
                      key: "map-simulate-user-pan",
                      onClick: () => {
                        onUserMapInteraction?.();
                        onViewChange({ center: [15, 50], zoom: 10 });
                      },
                      type: "button"
                    },
                    "Posunout mapu"
                  )
                : null,
              ...(situationFeatures?.features ?? []).map((feature) =>
                React.createElement(
                  "span",
                  {
                    "data-testid": `map-situation-feature-${feature.properties?.featureId ?? "feature"}`,
                    key: feature.properties?.featureId ?? feature.properties?.label ?? "feature"
                  },
                  feature.properties?.label ?? feature.properties?.featureId ?? "feature"
                )
              )
            ]
      ),
    formatTrackLabel: (object: {
      attributes?: { flightData?: { callsign?: string; icao24?: string; registration?: string } };
      objectId: string;
    }) =>
      object.attributes?.flightData?.callsign ??
      object.attributes?.flightData?.registration ??
      object.attributes?.flightData?.icao24 ??
      object.objectId
  };
});

afterEach(() => {
  mapHost.element = "div";
  cleanup();
  vi.useRealTimers();
  window.history.replaceState(null, "", "/");
  if (typeof window.localStorage?.clear === "function") {
    window.localStorage.clear();
  }
  Object.defineProperty(window, "matchMedia", {
    configurable: true,
    value: initialMatchMedia
  });
  Object.defineProperty(navigator, "geolocation", {
    configurable: true,
    value: initialGeolocation
  });
  Object.defineProperty(document, "visibilityState", {
    configurable: true,
    value: initialVisibilityState
  });
  vi.unstubAllEnvs();
  vi.restoreAllMocks();
});

describe("public entry", () => {
  function prepareVisitor(session?: Promise<Response>, place?: Promise<Response>, catalog?: () => Response) {
    vi.stubEnv("VITE_COP_AUTH_MODE", "oidc");
    vi.stubEnv("VITE_COP_BFF_SESSION_ENABLED", "true");
    vi.stubEnv("VITE_COP_OIDC_ISSUER", "https://auth.example.test/realms/cop");
    const fetchMock = vi.fn(async (input: RequestInfo | URL) => {
      const url = String(input);
      if (url.endsWith("/api/v1/auth/session")) return session ?? new Response(null, { status: 401 });
      if (url.includes("/api/v1/geocode/search") && place) return place;
      if (url.includes("/api/v1/map/catalog")) return catalog?.() ?? jsonResponse(testMapCatalogResponse());
      if (url.includes("/api/v1/map/query")) return jsonResponse(emptyMapQueryResponse([]));
      if (url.includes("/health/ready")) return jsonResponse({ status: "ok" });
      return jsonResponse({ items: [] });
    });
    const getCurrentPosition = vi.fn((_success: PositionCallback, error: PositionErrorCallback) =>
      error({ code: 1 } as GeolocationPositionError)
    );
    Object.defineProperty(navigator, "geolocation", { configurable: true, value: { getCurrentPosition } });
    vi.stubGlobal("fetch", fetchMock);
    return {
      getCurrentPosition,
      requests: () => fetchMock.mock.calls.map(([url]) => new URL(String(url), window.location.href).pathname)
    };
  }

  it("waits for a choice through session hydration without mounting a map or starting live traffic", async () => {
    let finish!: (response: Response) => void;
    const { getCurrentPosition, requests } = prepareVisitor(new Promise((resolve) => (finish = resolve)));
    render(<App />);
    const intro = screen.getByRole("dialog", { name: "Co právě potřebujete?" });
    expect(screen.queryByTestId("cop-map")).toBeNull();
    await act(async () => finish(new Response(null, { status: 401 })));
    expect(screen.getByRole("dialog")).toBe(intro);
    expect(requests()).toEqual(["/api/v1/auth/session"]);
    expect(getCurrentPosition).not.toHaveBeenCalled();
    fireEvent.click(within(intro).getByRole("button", { name: "Prohlédnout celou mapu" }));
    await screen.findByTestId("cop-map");
    await waitFor(() => expect(requests()).toContain("/api/v1/cop/tracks"));
    expect(requests().filter((path) => path === "/api/v1/map/catalog")).toHaveLength(1);
    expect(requests()).not.toContain("/api/v1/routing/profiles");
    expect(getCurrentPosition).not.toHaveBeenCalled();
    expect(window.localStorage.getItem("cop.public-welcome.v1")).toBe("dismissed");
  });

  it("supports entering a town without GPS and ignores an earlier search after an edit", async () => {
    let finish!: (response: Response) => void;
    const { getCurrentPosition, requests } = prepareVisitor(undefined, new Promise((resolve) => (finish = resolve)));
    render(<App />);
    fireEvent.click(await screen.findByRole("button", { name: /Výstrahy pro obec/u }));
    const input = await screen.findByRole("textbox", { name: "Obec nebo místo" });
    expect(screen.queryByTestId("cop-map")).toBeNull();
    expect(screen.queryByText("Incidenty a úkoly")).toBeNull();
    fireEvent.change(input, { target: { value: "Aš" } });
    fireEvent.click(screen.getByRole("button", { name: "Vyhledat" }));
    expect(screen.getByText(/Napište alespoň tři znaky/u)).toBeTruthy();
    expect(requests()).not.toContain("/api/v1/geocode/search");
    fireEvent.change(input, { target: { value: "Tábor" } });
    fireEvent.click(screen.getByRole("button", { name: "Vyhledat" }));
    expect(requests()).toContain("/api/v1/geocode/search");
    fireEvent.change(input, { target: { value: "Brno" } });
    await act(async () => finish(jsonResponse({ items: [{ id: "old", displayName: "Tábor", center: [14, 49] }] })));
    expect(screen.queryByText("Tábor")).toBeNull();
    expect(getCurrentPosition).not.toHaveBeenCalled();
  });

  it("keeps the chosen town workspace when the session check finishes late", async () => {
    let finish!: (response: Response) => void;
    const { getCurrentPosition, requests } = prepareVisitor(new Promise((resolve) => (finish = resolve)));
    window.localStorage.setItem("cop.user.preferences.v1.anonymous", JSON.stringify({ activeWorkspace: "map" }));
    render(<App />);
    fireEvent.click(screen.getByRole("button", { name: /Výstrahy pro obec/u }));
    const input = await screen.findByRole("textbox", { name: "Obec nebo místo" });
    fireEvent.change(input, { target: { value: "Brno" } });
    await act(async () => finish(new Response(null, { status: 401 })));
    expect(screen.getByDisplayValue("Brno")).toBe(input);
    expect(requests().filter((path) => path === "/api/v1/map/catalog")).toHaveLength(1);
    expect(requests()).not.toContain("/api/v1/cop/track-history");
    expect(requests()).not.toContain("/api/v1/cop/tracks");
    expect(requests()).not.toContain("/api/v1/map/query");
    expect(getCurrentPosition).not.toHaveBeenCalled();
  });

  it("retries a transient public catalog failure once and lets the visitor recover without losing the town", async () => {
    const catalog = vi.fn(() => new Response(null, { status: 503 }));
    const { getCurrentPosition, requests } = prepareVisitor(undefined, undefined, catalog);
    writeWatchedSafetyLocation({ label: "Tábor", lat: 49, lon: 14, source: "place" }, "anonymous");
    render(<App />);
    fireEvent.click(await screen.findByRole("button", { name: /Výstrahy pro obec/u }));
    expect(await screen.findByText("Místní výstrahy se načítají.")).toBeTruthy();
    const retry = await screen.findByRole("button", { name: "Zkusit načíst výstrahy znovu" }, { timeout: 5000 });
    expect(catalog).toHaveBeenCalledTimes(2);
    expect(screen.getByText("Aktuální výstrahy v okolí nelze spolehlivě ověřit.")).toBeTruthy();
    catalog.mockImplementation(() => jsonResponse(testMapCatalogResponse()));
    fireEvent.click(retry);
    await waitFor(() => expect(catalog).toHaveBeenCalledTimes(3));
    expect(screen.queryByText("Zkusit načíst výstrahy znovu")).toBeNull();
    expect(screen.getByRole("button", { name: /Zobrazit výstrahy v okolí.*Tábor/u })).toBeTruthy();
    expect(requests()).not.toContain("/api/v1/cop/track-history");
    expect(getCurrentPosition).not.toHaveBeenCalled();
  });

  it.each([401, 403, 429])("does not automatically retry a catalog response of %i", async (status) => {
    const catalog = vi.fn(() => new Response(null, { status }));
    prepareVisitor(undefined, undefined, catalog);
    writeWatchedSafetyLocation({ label: "Tábor", lat: 49, lon: 14, source: "place" }, "anonymous");
    render(<App />);
    fireEvent.click(await screen.findByRole("button", { name: /Výstrahy pro obec/u }));
    await screen.findByText("Aktuální výstrahy v okolí nelze spolehlivě ověřit.");
    expect(catalog).toHaveBeenCalledTimes(1);
    expect(screen.queryByText("Zkusit načíst výstrahy znovu")).toBeNull();
  });

  it("does not ask for GPS again when returning with a saved town", async () => {
    const { getCurrentPosition } = prepareVisitor();
    window.localStorage.setItem("cop.public-welcome.v1", "dismissed");
    writeWatchedSafetyLocation({ label: "Tábor", lat: 49, lon: 14, source: "place" }, "anonymous");
    render(<App />);
    await screen.findByTestId("cop-map");
    expect(screen.getByRole("button", { name: /Zobrazit výstrahy v okolí.*Tábor/u })).toBeTruthy();
    expect(getCurrentPosition).not.toHaveBeenCalled();
  });

  it("asks for location once on explicit choice and offers a town if permission is denied", async () => {
    const { getCurrentPosition } = prepareVisitor();
    render(<App />);
    fireEvent.click(await screen.findByRole("button", { name: /Situace kolem mě/u }));
    expect(await screen.findByText(/Přístup k poloze je zakázaný.*vyhledat obec/u)).toBeTruthy();
    expect(screen.getByRole("textbox", { name: "Obec nebo místo" })).toBeTruthy();
    expect(getCurrentPosition).toHaveBeenCalledTimes(1);
  });

  it("keeps reports behind sign-in", async () => {
    const { getCurrentPosition } = prepareVisitor();
    render(<App />);
    fireEvent.click(await screen.findByRole("button", { name: /Podat hlášení/u }));
    expect(await screen.findByText("Přihlaste se pro vložení hlášení")).toBeTruthy();
    expect(getCurrentPosition).not.toHaveBeenCalled();
  });

  it("requests sign-in before asking a visitor for the start of a route", async () => {
    const { getCurrentPosition, requests } = prepareVisitor();
    render(<App />);
    fireEvent.click(await screen.findByRole("button", { name: "Prohlédnout celou mapu" }));
    fireEvent.click(await screen.findByTestId("map-start-navigation"));
    expect(await screen.findByText("Přihlaste se pro výpočet trasy")).toBeTruthy();
    expect(getCurrentPosition).not.toHaveBeenCalled();
    expect(requests().some((path) => path.startsWith("/api/v1/routing/"))).toBe(false);
  });

  it("keeps alerts accessible after a WebGL failure and retries only the map", async () => {
    const { getCurrentPosition } = prepareVisitor();
    vi.spyOn(console, "error").mockImplementation(() => undefined);
    mapHost.element = () => {
      throw new Error("WebGL2 is required to display this map.");
    };
    render(<App />);
    fireEvent.click(await screen.findByRole("button", { name: "Prohlédnout celou mapu" }));
    expect(await screen.findByRole("button", { name: "Zobrazit výstrahy bez mapy" })).toBeTruthy();
    mapHost.element = "div";
    fireEvent.click(screen.getByRole("button", { name: "Zkusit mapu znovu" }));
    await screen.findByTestId("cop-map");
    expect(screen.queryByText("Aplikaci se nepodařilo vykreslit")).toBeNull();
    expect(getCurrentPosition).not.toHaveBeenCalled();
  });

  it("opens the dashboard after an authenticated session is restored", async () => {
    const { requests } = prepareVisitor(
      Promise.resolve(
        jsonResponse({
          authenticated: true,
          expiresAt: new Date(Date.now() + 300_000).toISOString(),
          profile: { subjectId: "operator-test", username: "operator" }
        })
      )
    );
    render(<App />);
    await screen.findByTestId("cop-map");
    expect(screen.queryByText("Co právě potřebujete?")).toBeNull();
    expect(requests()).toContain("/api/v1/routing/profiles");
    expect(requests()).toContain("/api/v1/me/preferences");
  });
});

describe("COP web dashboard", () => {
  it("keeps the web chat engine mounted but hidden for native call actions", () => {
    expect(hostMessagingSurfaceForNativeCall()).toEqual({
      frameMounted: true,
      open: false,
      pinned: false
    });
  });

  it("keeps a nonterminal chat call visible to the hidden media host", () => {
    expect(
      hostVisibleChatVoiceCall({
        at: Date.now(),
        callId: "call-1",
        direction: "outgoing",
        eligibleParticipants: [],
        kind: "direct",
        participants: [],
        phase: "connecting",
        roomId: "!room:example.test",
        type: "cop-chat:voice-call"
      })
    ).not.toBeNull();
  });

  it("keeps embedded media passive when the native host owns the call", () => {
    expect(
      hostKeepsEmbeddedMediaEngineActive({
        frameMounted: true,
        nativeBridgeAvailable: true,
        voiceCall: null
      })
    ).toBe(false);
    expect(
      hostKeepsEmbeddedMediaEngineActive({
        frameMounted: true,
        nativeBridgeAvailable: false,
        voiceCall: {
          at: Date.now(),
          callId: "call-1",
          direction: "outgoing",
          eligibleParticipants: [],
          kind: "direct",
          participants: [],
          phase: "connecting",
          roomId: "!room:example.test",
          type: "cop-chat:voice-call"
        }
      })
    ).toBe(true);
  });

  it("allows native APNs activation when WKWebView does not support browser push", () => {
    const unsupportedWebPush = {
      enabled: false,
      permission: "unsupported" as const,
      registered: false,
      standalone: true,
      status: "unsupported" as const,
      warnings: ["Tento prohlížeč nepodporuje webové push notifikace."]
    };

    expect(notificationEnableAvailable(true, true, unsupportedWebPush)).toBe(true);
    expect(notificationEnableAvailable(true, false, unsupportedWebPush)).toBe(false);
    expect(notificationEnableAvailable(false, true, unsupportedWebPush)).toBe(false);
  });

  it("chooses the strongest unread chat room from a summary snapshot", () => {
    expect(
      firstUnreadChatSummaryRoom({
        at: Date.now(),
        syncState: "ready",
        totalUnread: 4,
        type: "cop-chat:summary",
        unreadRooms: [
          { selection: "!low", title: "Low", unreadCount: 1 },
          { selection: "!high", title: "High", unreadCount: 3 },
          { selection: " ", title: "Invalid", unreadCount: 10 }
        ]
      })?.selection
    ).toBe("!high");
    expect(firstUnreadChatSummaryRoom(null)).toBeNull();
  });

  it("ignores stale or unready chat summaries for the host badge", () => {
    const now = Date.parse("2026-07-07T12:00:00.000Z");
    vi.useFakeTimers();
    vi.setSystemTime(new Date(now));
    const freshSummary = {
      at: now,
      syncState: "ready" as const,
      totalUnread: 2,
      type: "cop-chat:summary" as const,
      unreadRooms: [{ selection: "!ops", title: "Ops", unreadCount: 2 }]
    };
    const staleSummary = { ...freshSummary, at: now - 11 * 60 * 1000 };
    const syncingSummary = { ...freshSummary, syncState: "syncing" as const };

    expect(hostUsableChatSummary(freshSummary, now)).toEqual(freshSummary);
    expect(hostUnreadCountFromChatSummary(hostUsableChatSummary(freshSummary, now))).toBe(2);
    expect(hostUsableChatSummary(staleSummary, now)).toBeNull();
    expect(hostUnreadCountFromChatSummary(hostUsableChatSummary(staleSummary, now))).toBe(0);
    expect(hostUsableChatSummary(syncingSummary, now)).toBeNull();
    expect(firstUnreadChatSummaryRoom(staleSummary)).toBeNull();
  });

  it("keeps only fresh active chat voice-call snapshots visible to the host", () => {
    const now = Date.parse("2026-07-07T12:00:00.000Z");
    const ringingCall = encodeChatVoiceCall({
      callId: "call-1",
      direction: "incoming",
      phase: "ringing",
      roomId: "!ops",
      title: "Ops"
    });
    const freshCall = { ...ringingCall, at: now };
    const staleCall = { ...ringingCall, at: now - 6 * 60 * 1000 };
    const endedCall = { ...ringingCall, at: now, phase: "ended" as const };

    expect(hostVisibleChatVoiceCall(freshCall, now)).toEqual(freshCall);
    expect(hostIncomingChatVoiceCall(freshCall)).toEqual(freshCall);
    expect(hostVisibleChatVoiceCall(staleCall, now)).toBeNull();
    expect(hostVisibleChatVoiceCall(endedCall, now)).toBeNull();
    expect(hostNativeChatVoiceCall(freshCall, now)).toEqual(freshCall);
    expect(hostNativeChatVoiceCall(staleCall, now)).toBeNull();
    expect(hostNativeChatVoiceCall(endedCall, now)).toEqual(endedCall);
  });

  it("turns service-worker call wake messages into global host call state", () => {
    const receivedAt = Date.parse("2026-07-07T12:00:00.000Z");

    expect(
      pwaVoiceCallUpdateFromServiceWorkerMessage({
        callId: "call-1",
        receivedAt,
        roomId: "!ops:msg.zeleznalady.cz",
        senderDisplayName: "Jana Nováková",
        type: "cop:pwa:voice-call-incoming"
      })
    ).toEqual({
      action: "incoming",
      call: {
        at: receivedAt,
        callId: "call-1",
        direction: "incoming",
        eligibleParticipants: [],
        kind: "direct",
        participants: [],
        phase: "ringing",
        roomId: "!ops:msg.zeleznalady.cz",
        title: "Jana Nováková",
        type: "cop-chat:voice-call"
      }
    });
    expect(
      pwaVoiceCallUpdateFromServiceWorkerMessage({
        callId: "call-1",
        roomId: "!ops:msg.zeleznalady.cz",
        type: "cop:pwa:voice-call-ended"
      })
    ).toEqual({ action: "ended", callId: "call-1", roomId: "!ops:msg.zeleznalady.cz" });
    window.localStorage.setItem("cop.voice-call.endpoint-id.v1", "web:winner");
    expect(
      pwaVoiceCallUpdateFromServiceWorkerMessage({
        acceptedEndpointId: "web:other",
        callId: "call-1",
        roomId: "!ops:msg.zeleznalady.cz",
        type: "cop:pwa:voice-call-answered-elsewhere"
      })
    ).toEqual({ action: "ended", callId: "call-1", roomId: "!ops:msg.zeleznalady.cz" });
    expect(
      pwaVoiceCallUpdateFromServiceWorkerMessage({
        acceptedEndpointId: "web:winner",
        callId: "call-1",
        roomId: "!ops:msg.zeleznalady.cz",
        type: "cop:pwa:voice-call-answered-elsewhere"
      })
    ).toBeNull();
    expect(pwaVoiceCallUpdateFromServiceWorkerMessage({ type: "cop:pwa:voice-call-incoming" })).toBeNull();
  });

  it("formats structured weather station attribution from SIM without rendering objects", () => {
    expect(
      formatWeatherStationAttribution([
        { label: "ČHMÚ měřená meteorologická stanice", role: "observation", sourceId: "chmi_weather_stations" },
        { label: "Open-Meteo modelová předpověď", role: "forecast", sourceId: "open_meteo" },
        { label: "ČHMÚ měřená meteorologická stanice", role: "observation", sourceId: "chmi_weather_stations" }
      ])
    ).toBe("Zdroj: ČHMÚ měřená meteorologická stanice / měření · Open-Meteo modelová předpověď / předpověď");
  });

  it("keeps situation provider bounds stable while zooming into weather grids", () => {
    const initialBounds = { east: 16.2, north: 50.3, south: 49.4, west: 14.6 };
    const queryBounds = buildStableSituationQueryBounds(initialBounds);

    expect(queryBounds).toEqual({
      east: 17,
      north: 50.75,
      south: 49,
      west: 13.75
    });
    expect(mapBoundsContainedBy(queryBounds, { east: 15.85, north: 50.15, south: 49.55, west: 14.9 })).toBe(true);
    expect(mapBoundsContainedBy(queryBounds, { east: 17.1, north: 50.15, south: 49.55, west: 14.9 })).toBe(false);
  });

  it("keeps dense infrastructure requests isolated from mobile network context", () => {
    const groups = buildSituationMapRequestGroups(
      ["reference.infrastructure.communications", "public.mobile.network", "public.weather.observations"],
      8,
      "4G"
    );

    expect(groups.map((group) => group.layerIds)).toEqual([
      ["reference.infrastructure.communications"],
      ["public.mobile.network"],
      ["public.weather.observations"]
    ]);
    expect(groups.find((group) => group.layerIds.includes("reference.infrastructure.communications"))?.limit).toBe(
      5000
    );
    expect(groups.find((group) => group.layerIds.includes("public.mobile.network"))?.limit).toBe(5000);
    expect(groups.find((group) => group.layerIds.includes("public.weather.observations"))?.limit).toBe(500);
  });

  it("bounds trail route payloads at national and regional zoom levels", () => {
    expect(buildSituationMapRequestGroups(["public.trails.routes"], 7.5, undefined)).toEqual([]);
    expect(buildSituationMapRequestGroups(["public.trails.routes"], 10, undefined)[0]?.limit).toBe(100);
    expect(buildSituationMapRequestGroups(["public.trails.routes"], 12, undefined)[0]?.limit).toBe(250);
    expect(buildSituationMapRequestGroups(["public.trails.routes"], 14, undefined)[0]?.limit).toBe(500);
  });

  it("builds a local priority alert from user-location safety features by relevance", () => {
    const now = Date.now();
    const summary = buildPriorityAlertSummary({
      alerts: [],
      features: [
        {
          geometry: { coordinates: [14.438, 50.076], type: "Point" },
          properties: {
            category: "hydro_station",
            featureId: "hydro-near",
            floodStage: 2,
            label: "Vltava Praha",
            layer: "flood",
            observedAt: new Date(now - 5 * 60_000).toISOString(),
            sourceId: "chmi_hydro",
            tags: { dataSource: "safety-data" },
            validUntil: new Date(now + 60 * 60_000).toISOString()
          },
          type: "Feature"
        },
        {
          geometry: { coordinates: [17.65, 49.22], type: "Point" },
          properties: {
            category: "fire",
            featureId: "fire-far",
            fireStatus: "active",
            label: "Vzdálený požár",
            layer: "fire",
            observedAt: new Date(now - 2 * 60_000).toISOString(),
            severity: "critical",
            sourceId: "nasa_firms",
            tags: { dataSource: "safety-data" },
            validUntil: new Date(now + 60 * 60_000).toISOString()
          },
          type: "Feature"
        }
      ],
      mapView: { center: [14.4378, 50.0755], zoom: 11 },
      objects: [],
      proximityAlerts: [],
      userLocation: {
        lat: 50.0755,
        lon: 14.4378,
        updatedAt: new Date(now).toISOString()
      }
    });

    expect(summary.primary?.id).toBe("feature:hydro-near");
    expect(summary.primary?.badge).toBe("Hydrologie");
    expect(summary.additionalCount).toBe(0);
    expect(summary.reference.source).toBe("user");
  });

  it("does not use map center as a fallback for the top priority alert strip", () => {
    const now = Date.now();
    const summary = buildPriorityAlertSummary({
      alerts: [],
      features: [
        {
          geometry: { coordinates: [14.438, 50.076], type: "Point" },
          properties: {
            category: "hydro_station",
            featureId: "hydro-map-center",
            floodStage: 2,
            label: "Vltava Praha",
            layer: "flood",
            observedAt: new Date(now - 5 * 60_000).toISOString(),
            sourceId: "chmi_hydro",
            tags: { dataSource: "safety-data" },
            validUntil: new Date(now + 60 * 60_000).toISOString()
          },
          type: "Feature"
        }
      ],
      mapView: { center: [14.4378, 50.0755], zoom: 11 },
      objects: [],
      proximityAlerts: [],
      userLocation: null
    });

    expect(summary.primary).toBeNull();
    expect(summary.total).toBe(0);
    expect(summary.reference.source).toBe("map");
  });

  it("uses localized SIM safety metadata for priority alert titles", () => {
    const now = Date.now();
    const summary = buildPriorityAlertSummary({
      alerts: [],
      features: [
        {
          geometry: { coordinates: [14.438, 50.076], type: "Point" },
          properties: {
            category: "legacy.weather",
            featureId: "heat-near",
            hazardType: "legacy_hazard_text",
            label: "Fallback label",
            layer: "weather_alerts",
            localized: {
              cs: {
                headline: "Vysoké teploty v okolí"
              }
            },
            providerProperties: {
              presentation: {
                iconKey: "weather.temperature.high",
                styleKey: "heat-warning"
              },
              taxonomy: {
                sourceCode: "I.2",
                sourceSystem: "CHMI_SIVS",
                typeCode: "weather.temperature.high"
              }
            },
            severity: "warning",
            sourceId: "chmi_alerts",
            tags: { dataSource: "safety-data" },
            validUntil: new Date(now + 60 * 60_000).toISOString()
          },
          type: "Feature"
        }
      ],
      mapView: { center: [14.4378, 50.0755], zoom: 11 },
      objects: [],
      proximityAlerts: [],
      userLocation: {
        lat: 50.0755,
        lon: 14.4378,
        updatedAt: new Date(now).toISOString()
      }
    });

    expect(summary.primary?.title).toBe("Vysoké teploty v okolí");
    expect(summary.primary?.id).toBe("feature:heat-near");
  });

  it("keeps road SRTI warnings out of the top priority alert strip", () => {
    const now = Date.now();
    const summary = buildPriorityAlertSummary({
      alerts: [],
      features: [
        {
          geometry: { coordinates: [14.438, 50.076], type: "Point" },
          properties: {
            category: "road.accident",
            description: "Dopravně-bezpečnostní SRTI událost.",
            featureId: "road-accident",
            headline: "Dopravní nehoda",
            label: "Dopravní nehoda",
            layer: "warnings",
            severity: "critical",
            sourceId: "road_srti_lod",
            tags: { dataSource: "safety-data" },
            typeCode: "road.accident",
            validUntil: new Date(now + 60 * 60_000).toISOString()
          },
          type: "Feature"
        },
        {
          geometry: { coordinates: [14.44, 50.077], type: "Point" },
          properties: {
            category: "rescue",
            featureId: "hzs-incident",
            headline: "Zásah HZS",
            label: "Zásah HZS",
            layer: "warnings",
            severity: "warning",
            sourceId: "hzs_incidents",
            tags: { dataSource: "safety-data" },
            typeCode: "rescue.technical",
            validUntil: new Date(now + 60 * 60_000).toISOString()
          },
          type: "Feature"
        }
      ],
      mapView: { center: [14.4378, 50.0755], zoom: 11 },
      objects: [],
      proximityAlerts: [],
      userLocation: {
        lat: 50.0755,
        lon: 14.4378,
        updatedAt: new Date(now).toISOString()
      }
    });

    expect(summary.primary?.id).toBe("feature:hzs-incident");
    expect(summary.primary?.title).toBe("Zásah HZS");
    expect(summary.total).toBe(1);
    expect(summary.additionalCount).toBe(0);
  });

  it("keeps technical server alerts and track lifecycle out of the public priority alert strip", () => {
    const now = Date.now();
    const summary = buildPriorityAlertSummary({
      alerts: [
        {
          alertId: "track-lost-1",
          detail: "Track lifecycle stop.",
          observedAt: new Date(now - 60_000).toISOString(),
          severity: "critical",
          status: "ACTIVE",
          title: "TRACK_LOST",
          type: "TRACK_LOST",
          updatedAt: new Date(now - 30_000).toISOString()
        },
        {
          alertId: "source-degraded-1",
          detail: "Provider degraded.",
          observedAt: new Date(now - 60_000).toISOString(),
          severity: "warning",
          status: "ACTIVE",
          title: "SOURCE_DEGRADED",
          type: "SOURCE_DEGRADED",
          updatedAt: new Date(now - 30_000).toISOString()
        }
      ],
      features: [
        {
          geometry: { coordinates: [14.438, 50.076], type: "Point" },
          properties: {
            category: "weather",
            featureId: "weather-context",
            label: "Měřené počasí",
            layer: "weather",
            observedAt: new Date(now - 5 * 60_000).toISOString(),
            severity: "warning",
            sourceId: "chmi_weather_stations"
          },
          type: "Feature"
        }
      ],
      mapView: { center: [14.4378, 50.0755], zoom: 11 },
      objects: [
        {
          affiliation: "UNKNOWN",
          confidence: 0.2,
          domain: "LAND",
          lastUpdatedAt: new Date(now - 10_000).toISOString(),
          objectId: "low-confidence-track",
          objectType: "VEHICLE",
          position: { lat: 50.076, lon: 14.438 },
          status: "STALE",
          synthetic: false
        }
      ],
      proximityAlerts: [],
      userLocation: null
    });

    expect(summary.total).toBe(0);
    expect(summary.primary).toBeNull();
  });

  it.each([
    "?copLat=50.318253&copLon=15.134050&copZoom=13&copLabel=Košík",
    "?sv=1&slon=15.134050&slat=50.318253&sz=13&sbr=0&spi=0&sws=map&sbase=civil"
  ])("keeps a linked camera through delayed BFF authentication and profile hydration: %s", async (search) => {
    vi.stubEnv("VITE_COP_AUTH_MODE", "oidc");
    vi.stubEnv("VITE_COP_BFF_SESSION_ENABLED", "true");
    vi.stubEnv("VITE_COP_OIDC_ISSUER", "https://auth.example.test/realms/cop");
    vi.stubEnv("VITE_COP_OIDC_CLIENT_ID", "cop-web");
    window.history.replaceState(null, "", `/${search}`);
    window.localStorage.setItem(
      "cop.user.preferences.v1.subject-link",
      JSON.stringify({
        autoFit: true,
        mapView: { center: [14.42, 50.08], zoom: 8 }
      })
    );
    let resolveSession!: (value: Response) => void;
    let resolveProfile!: (value: Response) => void;
    const session = new Promise<Response>((resolve) => {
      resolveSession = resolve;
    });
    const profile = new Promise<Response>((resolve) => {
      resolveProfile = resolve;
    });
    const fetchMock = vi.fn(async (input: RequestInfo | URL, init?: RequestInit) => {
      const url = String(input);
      if (url.endsWith("/api/v1/auth/session")) return session;
      if (url.includes("/api/v1/me/preferences")) {
        if (!init?.method || init.method === "GET") return profile;
        return jsonResponse({ preferences: {}, alertPreferences: {}, updatedAt: new Date().toISOString() });
      }
      if (url.includes("/health/ready")) return jsonResponse({ status: "ok", timestamp: new Date().toISOString() });
      if (url.includes("/api/v1/map/catalog")) return jsonResponse(testMapCatalogResponse());
      if (url.includes("/api/v1/map/features")) return jsonResponse(emptyMapQueryResponse([]));
      return jsonResponse({ items: [] });
    });
    vi.stubGlobal("fetch", fetchMock);
    render(
      <React.StrictMode>
        <App />
      </React.StrictMode>
    );
    const center = () => screen.getByTestId("cop-map").getAttribute("data-focus-center");
    await waitFor(() => expect(center()).toBe("15.13405,50.31825"));
    await act(async () => {
      resolveSession(
        jsonResponse({
          authenticated: true,
          expiresAt: new Date(Date.now() + 300_000).toISOString(),
          profile: { subjectId: "subject-link", username: "link-test", name: "Link test" }
        })
      );
    });
    await waitFor(() =>
      expect(fetchMock.mock.calls.some(([url]) => String(url).includes("/api/v1/me/preferences"))).toBe(true)
    );
    await waitFor(() => expect(center()).toBe("15.13405,50.31825"));
    await act(async () => {
      resolveProfile(
        jsonResponse({
          actor: { authMode: "oidc", subjectId: "subject-link", username: "link-test" },
          alertPreferences: {},
          preferences: { autoFit: true, mapView: { center: [16.6, 49.2], zoom: 7 } },
          updatedAt: new Date().toISOString()
        })
      );
    });
    await waitFor(() => expect(center()).toBe("15.13405,50.31825"));
    expect(screen.getByTestId("cop-map").getAttribute("data-auto-fit")).toBe("false");
    fireEvent.click(screen.getByTestId("map-simulate-user-pan"));
    expect(center()).toBe("15.00000,50.00000");
  });

  it("starts the map over Czechia when persisted location center is unusable", async () => {
    installMatchMedia(true);
    window.localStorage.setItem(
      "cop.user.preferences.v1.lab",
      JSON.stringify({
        autoFit: false,
        mapView: { center: [0, 0], zoom: 9 }
      })
    );
    Object.defineProperty(navigator, "geolocation", {
      configurable: true,
      value: undefined
    });

    const fetchMock = vi.fn(async (input: RequestInfo | URL, init?: RequestInit) => {
      const url = String(input);
      if (url.includes("/health/ready")) {
        return jsonResponse({ status: "ok", timestamp: "2026-05-19T08:00:00Z" });
      }
      if (url.includes("/api/v1/me/preferences")) {
        return jsonResponse({
          actor: {
            authMode: "lab",
            displayName: "Lab operator",
            subjectId: "lab",
            username: "lab"
          },
          alertPreferences: {},
          preferences: {},
          updatedAt: "2026-05-19T08:00:00Z"
        });
      }
      if (url.includes("/api/v1/map/catalog")) {
        return jsonResponse(testMapCatalogResponse());
      }
      if (url.includes("/api/v1/map/features")) {
        return jsonResponse(emptyMapQueryResponse([]));
      }
      return jsonResponse({ init, items: [] });
    });
    vi.stubGlobal("fetch", fetchMock);

    render(<App />);

    const expectedCenter = `${defaultMapCenter[0].toFixed(5)},${defaultMapCenter[1].toFixed(5)}`;
    await waitFor(() => expect(screen.getByTestId("cop-map").getAttribute("data-initial-center")).toBe(expectedCenter));
    expect(screen.getByTestId("cop-map").getAttribute("data-focus-center")).toBe(expectedCenter);
  });

  it("restores catalog defaults when a persisted profile contains an empty layer selection", async () => {
    vi.stubEnv("VITE_COP_AUTH_MODE", "hybrid");
    vi.stubEnv("VITE_COP_BFF_SESSION_ENABLED", "false");
    vi.stubEnv("VITE_COP_OIDC_ISSUER", "https://auth.example.test/realms/cop");
    vi.stubEnv("VITE_COP_OIDC_CLIENT_ID", "cop-web");
    window.localStorage.setItem(
      "cop.oidc.session.v1",
      JSON.stringify({
        accessToken: "persisted-token",
        expiresAt: Date.now() + 120_000,
        profile: { name: "COP Operator", subjectId: "user-1", username: "operator" },
        refreshToken: "persisted-refresh"
      })
    );
    window.localStorage.setItem("cop.user.preferences.v1.user-1", JSON.stringify({ catalogLayerIds: [] }));
    Object.defineProperty(navigator, "geolocation", {
      configurable: true,
      value: undefined
    });

    const fetchMock = vi.fn(async (input: RequestInfo | URL, init?: RequestInit) => {
      const url = String(input);
      if (url.includes("/health/ready")) {
        return jsonResponse({ status: "ok", timestamp: "2026-05-19T08:00:00Z" });
      }
      if (url.includes("/api/v1/me/preferences")) {
        return jsonResponse({
          actor: {
            authMode: "lab",
            displayName: "Lab operator",
            subjectId: "lab",
            username: "lab"
          },
          alertPreferences: {},
          preferences: { catalogLayerIds: [] },
          updatedAt: "2026-05-19T08:00:00Z"
        });
      }
      if (url.includes("/api/v1/map/catalog")) {
        return jsonResponse(testMapCatalogResponse());
      }
      if (url.includes("/api/v1/map/query")) {
        return jsonResponse(emptyMapQueryResponse(["public.weather.current"]));
      }
      return jsonResponse({ init, items: [] });
    });
    vi.stubGlobal("fetch", fetchMock);

    render(<App />);

    await waitFor(
      () =>
        expect(
          fetchMock.mock.calls.some(
            ([url, options]) =>
              String(url).includes("/api/v1/map/query") &&
              typeof options === "object" &&
              options !== null &&
              "body" in options &&
              String(options.body).includes("public.weather.current")
          )
        ).toBe(true),
      { timeout: 2500 }
    );
    expect(screen.getByTestId("cop-map").getAttribute("data-map-layer-label")).not.toBe("žádná vrstva");
  });

  it("does not restore selected layers from anonymous local storage on a fresh anonymous start", async () => {
    vi.stubEnv("VITE_COP_AUTH_MODE", "hybrid");
    vi.stubEnv("VITE_COP_OIDC_ISSUER", "https://auth.example.test/realms/cop");
    vi.stubEnv("VITE_COP_OIDC_CLIENT_ID", "cop-web");
    window.localStorage.setItem(
      "cop.user.preferences.v1.anonymous",
      JSON.stringify({
        catalogLayerIds: ["public.mobile.network"],
        safetyLayerIds: ["warnings"],
        situationLayerIds: ["weather"],
        takLayerIds: ["mobile"],
        trackLayerIds: ["air-situation"]
      })
    );
    Object.defineProperty(navigator, "geolocation", {
      configurable: true,
      value: undefined
    });

    const fetchMock = vi.fn(async (input: RequestInfo | URL, init?: RequestInit) => {
      const url = String(input);
      if (url.includes("/health/ready")) {
        return jsonResponse({ status: "ok", timestamp: "2026-05-19T08:00:00Z" });
      }
      if (url.includes("/api/v1/map/catalog")) {
        return jsonResponse(testMapCatalogResponse());
      }
      return jsonResponse({ init, items: [] });
    });
    vi.stubGlobal("fetch", fetchMock);

    render(<App />);
    fireEvent.click(await screen.findByRole("button", { name: "Prohlédnout celou mapu" }));

    await waitFor(() =>
      expect(screen.getByTestId("cop-map").getAttribute("data-map-layer-label")).toBe("žádná vrstva")
    );
    expect(fetchMock.mock.calls.some(([url]) => String(url).includes("/api/v1/me/preferences"))).toBe(false);
  });

  it("focuses the map on the current device location after the location button is clicked", async () => {
    installMatchMedia(true);
    const getCurrentPosition = vi.fn((success: PositionCallback) => {
      success({
        coords: {
          accuracy: 12,
          altitude: null,
          altitudeAccuracy: null,
          heading: null,
          latitude: 50.087,
          longitude: 14.421,
          speed: null
        },
        timestamp: Date.parse("2026-05-19T08:00:00Z")
      } as GeolocationPosition);
    });
    Object.defineProperty(navigator, "geolocation", {
      configurable: true,
      value: { getCurrentPosition }
    });

    const fetchMock = vi.fn(async (input: RequestInfo | URL, init?: RequestInit) => {
      const url = String(input);
      if (url.includes("/health/ready")) {
        return jsonResponse({ status: "ok", timestamp: "2026-05-19T08:00:00Z" });
      }
      if (url.includes("/api/v1/me/preferences")) {
        return jsonResponse({
          actor: {
            authMode: "lab",
            displayName: "Lab operator",
            subjectId: "lab",
            username: "lab"
          },
          alertPreferences: {},
          preferences: {},
          updatedAt: "2026-05-19T08:00:00Z"
        });
      }
      if (url.includes("/api/v1/map/catalog")) {
        return jsonResponse(testMapCatalogResponse());
      }
      if (url.includes("/api/v1/map/features")) {
        return jsonResponse(emptyMapQueryResponse([]));
      }
      return jsonResponse({ init, items: [] });
    });
    vi.stubGlobal("fetch", fetchMock);

    render(<App />);
    await waitFor(() => expect(screen.getByTestId("cop-map")).toBeTruthy());

    fireEvent.click(screen.getByTestId("map-request-user-location"));

    await waitFor(() => expect(getCurrentPosition).toHaveBeenCalled());
    await waitFor(() => expect(screen.getByTestId("cop-map").getAttribute("data-focus-view-request")).toBe("1"));
    expect(screen.getByTestId("cop-map").getAttribute("data-focus-center")).toBe("14.42100,50.08700");
    expect(screen.getByTestId("cop-map").getAttribute("data-focus-user-location-request")).toBe("0");
  });

  it("reports denied location access and ignores a late startup fix without moving the map", async () => {
    installMatchMedia(true);
    let startupSuccess: PositionCallback | undefined;
    let manualError: PositionErrorCallback | null | undefined;
    const getCurrentPosition = vi.fn((success: PositionCallback, error?: PositionErrorCallback | null) => {
      if (!startupSuccess) startupSuccess = success;
      else manualError = error;
    });
    const watchPosition = vi.fn();
    Object.defineProperty(navigator, "geolocation", {
      configurable: true,
      value: { getCurrentPosition, watchPosition }
    });
    vi.stubGlobal(
      "fetch",
      vi.fn(async (input: RequestInfo | URL) => {
        const url = String(input);
        if (url.includes("/health/ready")) return jsonResponse({ status: "ok" });
        if (url.includes("/api/v1/map/catalog")) return jsonResponse(testMapCatalogResponse());
        if (url.includes("/api/v1/map/features")) return jsonResponse(emptyMapQueryResponse([]));
        return jsonResponse({ items: [] });
      })
    );
    render(<App />);
    await waitFor(() => expect(startupSuccess).toBeDefined());
    const map = screen.getByTestId("cop-map");
    const center = map.getAttribute("data-focus-center");
    fireEvent.click(screen.getByTestId("map-request-user-location"));
    await waitFor(() => expect(manualError).toBeDefined());
    expect(map.getAttribute("data-user-location-pending")).toBe("true");
    await act(async () => {
      manualError?.({ code: 1 } as GeolocationPositionError);
    });
    await waitFor(() =>
      expect(map.getAttribute("data-user-location-status")).toContain("Přístup k poloze je zakázaný")
    );
    expect(map.getAttribute("data-user-location-pending")).toBe("false");
    await act(async () => {
      startupSuccess?.({
        coords: { latitude: 50, longitude: 15, accuracy: 10, heading: null, speed: null }
      } as GeolocationPosition);
    });
    expect(map.getAttribute("data-user-location-status")).toContain("Přístup k poloze je zakázaný");
    expect(map.getAttribute("data-focus-center")).toBe(center);
    expect(map.getAttribute("data-focus-view-request")).toBe("0");
    expect(watchPosition).not.toHaveBeenCalled();
  });

  it("loads the device location on startup without enabling map follow", async () => {
    installMatchMedia(true);
    const getCurrentPosition = vi.fn((success: PositionCallback) => {
      success({
        coords: {
          accuracy: 9,
          altitude: null,
          altitudeAccuracy: null,
          heading: 87,
          latitude: 50.087,
          longitude: 14.421,
          speed: 1.2
        },
        timestamp: Date.parse("2026-05-19T08:00:00Z")
      } as GeolocationPosition);
    });
    Object.defineProperty(navigator, "geolocation", {
      configurable: true,
      value: { getCurrentPosition }
    });

    const fetchMock = vi.fn(async (input: RequestInfo | URL, init?: RequestInit) => {
      const url = String(input);
      if (url.includes("/health/ready")) {
        return jsonResponse({ status: "ok", timestamp: "2026-05-19T08:00:00Z" });
      }
      if (url.includes("/api/v1/me/preferences")) {
        return jsonResponse({
          actor: {
            authMode: "lab",
            displayName: "Lab operator",
            subjectId: "lab",
            username: "lab"
          },
          alertPreferences: {},
          preferences: {},
          updatedAt: "2026-05-19T08:00:00Z"
        });
      }
      if (url.includes("/api/v1/map/catalog")) {
        return jsonResponse(testMapCatalogResponse());
      }
      if (url.includes("/api/v1/map/features")) {
        return jsonResponse(emptyMapQueryResponse([]));
      }
      return jsonResponse({ init, items: [] });
    });
    vi.stubGlobal("fetch", fetchMock);

    render(<App />);

    await waitFor(() => expect(getCurrentPosition).toHaveBeenCalled());
    await waitFor(() =>
      expect(screen.getByTestId("cop-map").getAttribute("data-user-location")).toBe("14.42100,50.08700")
    );
    expect(screen.getByTestId("cop-map").getAttribute("data-user-location-follow-enabled")).toBe("false");
    expect(screen.getByTestId("cop-map").getAttribute("data-focus-view-request")).toBe("0");
  });

  it("keeps the user location marker live and follows it only when enabled", async () => {
    installMatchMedia(true);
    const makePosition = (latitude: number, longitude: number): GeolocationPosition =>
      ({
        coords: {
          accuracy: 10,
          altitude: null,
          altitudeAccuracy: null,
          heading: null,
          latitude,
          longitude,
          speed: null
        },
        timestamp: Date.parse("2026-05-19T08:00:00Z")
      }) as GeolocationPosition;
    const watchCallbacks: PositionCallback[] = [];
    const getCurrentPosition = vi.fn((success: PositionCallback) => {
      success(makePosition(50.087, 14.421));
    });
    const watchPosition = vi.fn((success: PositionCallback) => {
      watchCallbacks.push(success);
      return 10 + watchCallbacks.length;
    });
    const clearWatch = vi.fn();
    Object.defineProperty(navigator, "geolocation", {
      configurable: true,
      value: { clearWatch, getCurrentPosition, watchPosition }
    });

    const fetchMock = vi.fn(async (input: RequestInfo | URL, init?: RequestInit) => {
      const url = String(input);
      if (url.includes("/health/ready")) {
        return jsonResponse({ status: "ok", timestamp: "2026-05-19T08:00:00Z" });
      }
      if (url.includes("/api/v1/me/preferences")) {
        return jsonResponse({
          actor: {
            authMode: "lab",
            displayName: "Lab operator",
            subjectId: "lab",
            username: "lab"
          },
          alertPreferences: {},
          preferences: {},
          updatedAt: "2026-05-19T08:00:00Z"
        });
      }
      if (url.includes("/api/v1/map/catalog")) {
        return jsonResponse(testMapCatalogResponse());
      }
      if (url.includes("/api/v1/map/features")) {
        return jsonResponse(emptyMapQueryResponse([]));
      }
      return jsonResponse({ init, items: [] });
    });
    vi.stubGlobal("fetch", fetchMock);

    render(<App />);
    await waitFor(() => expect(screen.getByTestId("cop-map")).toBeTruthy());

    fireEvent.click(screen.getByTestId("map-request-user-location"));

    await waitFor(() => expect(getCurrentPosition).toHaveBeenCalled());
    expect(watchPosition).not.toHaveBeenCalled();
    await waitFor(() =>
      expect(screen.getByTestId("cop-map").getAttribute("data-user-location")).toBe("14.42100,50.08700")
    );
    expect(screen.getByTestId("cop-map").getAttribute("data-focus-center")).toBe("14.42100,50.08700");

    fireEvent.click(screen.getByTestId("map-follow-user-location"));

    await waitFor(() =>
      expect(screen.getByTestId("cop-map").getAttribute("data-user-location-follow-enabled")).toBe("true")
    );
    await waitFor(() => expect(watchPosition).toHaveBeenCalledTimes(1));
    await waitFor(() =>
      expect(screen.getByTestId("cop-map").getAttribute("data-focus-center")).toBe("14.42100,50.08700")
    );

    act(() => {
      watchCallbacks[0]?.(makePosition(50.088, 14.422));
    });

    await waitFor(() =>
      expect(screen.getByTestId("cop-map").getAttribute("data-user-location")).toBe("14.42200,50.08800")
    );
    await waitFor(() =>
      expect(screen.getByTestId("cop-map").getAttribute("data-focus-center")).toBe("14.42200,50.08800")
    );

    fireEvent.click(screen.getByTestId("map-follow-user-location"));

    await waitFor(() =>
      expect(screen.getByTestId("cop-map").getAttribute("data-user-location-follow-enabled")).toBe("false")
    );
    expect(clearWatch).toHaveBeenCalledWith(11);

    fireEvent.click(screen.getByTestId("map-follow-user-location"));

    await waitFor(() =>
      expect(screen.getByTestId("cop-map").getAttribute("data-user-location-follow-enabled")).toBe("true")
    );
    await waitFor(() => expect(watchPosition).toHaveBeenCalledTimes(2));

    fireEvent.click(screen.getByTestId("map-simulate-user-pan"));

    await waitFor(() =>
      expect(screen.getByTestId("cop-map").getAttribute("data-user-location-follow-enabled")).toBe("false")
    );
    expect(clearWatch).toHaveBeenCalledWith(12);
    expect(screen.getByTestId("cop-map").getAttribute("data-focus-center")).toBe("15.00000,50.00000");

    act(() => {
      watchCallbacks.at(-1)?.(makePosition(50.09, 14.424));
    });

    expect(screen.getByTestId("cop-map").getAttribute("data-user-location")).toBe("14.42200,50.08800");
    expect(screen.getByTestId("cop-map").getAttribute("data-focus-center")).toBe("15.00000,50.00000");
  });

  it("renders SIM tracks returned from COP API", async () => {
    installMatchMedia(true);
    const fetchMock = vi.fn(async (input: RequestInfo | URL, _init?: RequestInit) => {
      const url = String(input);
      if (url.includes("/health/ready")) {
        return jsonResponse({ status: "ok", timestamp: "2026-05-19T08:00:00Z" });
      }
      if (url.includes("/api/v1/me/preferences")) {
        return jsonResponse({
          actor: {
            authMode: "lab",
            displayName: "Lab operator",
            subjectId: "lab",
            username: "lab"
          },
          alertPreferences: {},
          preferences: {
            trackHistoryLimit: 120,
            trackHistoryWindowSeconds: 180
          },
          updatedAt: "2026-05-19T08:00:00Z"
        });
      }
      if (url.includes("/api/v1/map/catalog")) {
        return jsonResponse(testMapCatalogResponse());
      }
      if (url.includes("/api/v1/sources/health")) {
        return jsonResponse({
          items: [
            {
              acceptedEvents: 2,
              currentTracks: 2,
              sourceSystemId: "sim-air-situation-001",
              displayName: "COP Air Situation Simulator",
              expiredTracks: 0,
              health: "ONLINE",
              lowConfidenceTracks: 0,
              sourceType: "SIMULATOR",
              staleTracks: 0,
              status: "ACTIVE",
              synthetic: true,
              totalTracks: 2
            }
          ]
        });
      }
      if (url.includes("/api/v1/sources")) {
        return jsonResponse({
          items: [
            {
              sourceSystemId: "sim-air-situation-001",
              displayName: "COP Air Situation Simulator",
              sourceType: "SIMULATOR",
              status: "ACTIVE",
              synthetic: true
            }
          ]
        });
      }
      if (url.includes("/api/v1/cop/tracks?includeSynthetic=true")) {
        return jsonResponse({
          items: [
            {
              objectId: "AIR_SIM_AIRCRAFT-0001",
              objectType: "AIRCRAFT",
              affiliation: "FRIEND",
              domain: "AIR",
              status: "ACTIVE",
              confidence: 0.91,
              synthetic: true,
              attributes: {
                provenance: {
                  adapterId: "sim-adapter",
                  adapterVersion: "0.1.0",
                  sourceSystemId: "sim-air-situation-001"
                }
              },
              position: {
                lat: 50.087,
                lon: 14.421
              }
            },
            {
              objectId: "AIR_SIM_UAV-0001",
              objectType: "UAV",
              affiliation: "FRIEND",
              domain: "AIR",
              status: "ACTIVE",
              confidence: 0.82,
              synthetic: true,
              position: {
                lat: 50.09,
                lon: 14.43
              }
            }
          ]
        });
      }
      if (url.includes("/api/v1/cop/track-history?")) {
        return jsonResponse({
          items: [
            {
              objectId: "AIR_SIM_AIRCRAFT-0001",
              points: [
                {
                  affiliation: "FRIEND",
                  lat: 50.087,
                  lon: 14.421,
                  objectId: "AIR_SIM_AIRCRAFT-0001",
                  timestamp: "2026-05-19T08:00:00Z"
                }
              ]
            }
          ]
        });
      }
      throw new Error(`Unexpected request ${url}`);
    });

    vi.stubGlobal("fetch", fetchMock);
    render(<App />);

    await waitFor(() => expect(screen.getAllByText("AIR_SIM_AIRCRAFT-0001").length).toBeGreaterThan(0));
    expect(screen.getByTestId("cop-map").textContent).toContain("AIR_SIM_UAV-0001");
    expect(screen.getByTestId("cop-map").getAttribute("data-map-interaction-suspended")).toBe("false");
    fireEvent.click(
      within(screen.getByRole("navigation", { name: "Situační pracovní plocha" })).getByRole("button", {
        name: "Chat"
      })
    );
    expect(screen.getByTestId("cop-map").getAttribute("data-map-interaction-suspended")).toBe("false");
    expect(screen.getByText("Standardní operační symbol")).toBeTruthy();
    expect(screen.queryByText("APP6-AIR-FRIEND-AIRCRAFT-ACTIVE")).toBeNull();
    expect(screen.queryByText("SFAP-----------")).toBeNull();
    expect(screen.getByText("SIM")).toBeTruthy();
    expect(screen.queryByText("Source Registry")).toBeNull();
    expect(screen.getByTestId("catalog-layer-rail")).toBeTruthy();
    fireEvent.click(screen.getByRole("button", { name: /Letecký provoz/u }));
    const catalogDrawer = screen.getByTestId("catalog-layer-drawer");
    expect(within(catalogDrawer).getByText("Veřejné lety")).toBeTruthy();
    expect((within(catalogDrawer).getByRole("checkbox", { name: /Veřejné lety/u }) as HTMLInputElement).checked).toBe(
      true
    );
    expect(within(catalogDrawer).getByText("Simulace")).toBeTruthy();
    expect((within(catalogDrawer).getByRole("checkbox", { name: /Simulace/u }) as HTMLInputElement).checked).toBe(true);
    fireEvent.click(
      within(screen.getByRole("navigation", { name: "Mobilní navigace" })).getByRole("button", { name: "Vrstvy" })
    );
    const mobileSheet = screen.getByTestId("mobile-sheet-surface");
    expect(screen.getByTestId("cop-map").getAttribute("data-map-interaction-suspended")).toBe("true");
    const mobilePublicFlightToggle = within(mobileSheet).getByRole("checkbox", {
      name: /Veřejné lety/u
    }) as HTMLInputElement;
    expect(mobilePublicFlightToggle.checked).toBe(true);
    fireEvent.click(mobilePublicFlightToggle);
    expect(mobilePublicFlightToggle.checked).toBe(false);
    const sheetGrip = within(mobileSheet).getByRole("button", { name: "Stáhnout panel dolů" });
    fireEvent.pointerDown(sheetGrip, { button: 0, clientY: 100, pointerId: 7, pointerType: "touch" });
    fireEvent.pointerMove(sheetGrip, { clientY: 190, pointerId: 7, pointerType: "touch" });
    fireEvent.pointerUp(sheetGrip, { clientY: 190, pointerId: 7, pointerType: "touch" });
    expect(screen.queryByTestId("mobile-sheet-surface")).toBeNull();
    const mapWorkspaceTab = screen
      .getAllByRole("button", { name: /Mapa/u })
      .find((button) => button.classList.contains("workspace-tab"));
    expect(mapWorkspaceTab?.getAttribute("aria-pressed")).toBe("true");
    fireEvent.click(screen.getByRole("button", { name: /Přehled/u }));
    expect(screen.getByText("Zobrazit simulovaná data")).toBeTruthy();
    const objectSearchInput = screen.getAllByLabelText("Hledat v zobrazených objektech")[0] as HTMLInputElement;
    fireEvent.change(objectSearchInput, { target: { value: "UAV" } });
    await waitFor(() => expect(screen.getByTestId("cop-map").textContent).toContain("AIR_SIM_UAV-0001"));
    expect(screen.getByTestId("cop-map").textContent).not.toContain("AIR_SIM_AIRCRAFT-0001");
    expect(screen.getAllByText("1 z 2").length).toBeGreaterThan(0);
    const clearSearchButton = screen.getAllByRole("button", { name: "Vymazat hledání" })[0];
    if (!clearSearchButton) {
      throw new Error("Clear search button not found");
    }
    fireEvent.click(clearSearchButton);
    await waitFor(() => expect(screen.getByTestId("cop-map").textContent).toContain("AIR_SIM_AIRCRAFT-0001"));
    expect(screen.getByText("Profily pohledu")).toBeTruthy();
    fireEvent.click(screen.getByRole("button", { name: /UAV watch/u }));
    expect(screen.getByText("Aktivní: UAV watch")).toBeTruthy();
    expect(
      screen.getAllByText("UAV").some((node) => node.closest(".source-layer-toggle")?.textContent?.includes("1"))
    ).toBe(true);
    const workspaceNavigation = screen.getByRole("navigation", { name: "Situační pracovní plocha" });
    const moreSummary = within(workspaceNavigation).getByText("Další").closest("summary");
    expect(moreSummary).toBeTruthy();
    if (!moreSummary) {
      throw new Error("More tools menu was not rendered.");
    }
    fireEvent.click(moreSummary);
    const sourcesButton = within(workspaceNavigation).getByRole("button", { name: /Zdroje/u });
    fireEvent.click(sourcesButton);
    expect(sourcesButton.classList.contains("active")).toBe(true);
    expect(screen.getAllByText("COP Air Situation Simulator").length).toBeGreaterThan(0);
    expect(fetchMock).toHaveBeenCalledWith(expect.stringContaining("/api/v1/cop/tracks?includeSynthetic=true"), {
      headers: { Authorization: "Bearer dev-lab-token" }
    });
    expect(fetchMock).toHaveBeenCalledWith(expect.stringContaining("/api/v1/cop/track-history?seconds=180&limit=120"), {
      headers: { Authorization: "Bearer dev-lab-token" }
    });

    fireEvent.click(screen.getByTitle("Moje nastavení"));
    fireEvent.click(screen.getByRole("tab", { name: "Mapa" }));
    expect(screen.getByText("Čas historie")).toBeTruthy();
    expect(screen.getByRole("button", { name: "60s" }).getAttribute("aria-pressed")).toBe("true");
    fireEvent.click(screen.getByRole("button", { name: "60s" }));
    expect(screen.getByRole("button", { name: "60s" }).getAttribute("aria-pressed")).toBe("true");
  });

  it("keeps integrated chat open and focuses the map when chat sends a location", async () => {
    const fetchMock = vi.fn(async (input: RequestInfo | URL, _init?: RequestInit) => {
      const url = String(input);
      if (url.includes("/health/ready")) {
        return jsonResponse({ status: "ok", timestamp: "2026-05-19T08:00:00Z" });
      }
      if (url.includes("/api/v1/me/preferences")) {
        return jsonResponse({
          actor: {
            authMode: "lab",
            displayName: "Lab operator",
            subjectId: "lab",
            username: "lab"
          },
          alertPreferences: {},
          preferences: {
            trackHistoryLimit: 120,
            trackHistoryWindowSeconds: 180
          },
          updatedAt: "2026-05-19T08:00:00Z"
        });
      }
      if (url.includes("/api/v1/map/catalog")) {
        return jsonResponse(testMapCatalogResponse());
      }
      if (url.includes("/api/v1/sources/health")) {
        return jsonResponse({ items: [] });
      }
      if (url.includes("/api/v1/sources")) {
        return jsonResponse({ items: [] });
      }
      if (url.includes("/api/v1/cop/tracks?includeSynthetic=true")) {
        return jsonResponse({ items: [] });
      }
      if (url.includes("/api/v1/cop/track-history?")) {
        return jsonResponse({ items: [] });
      }
      if (url.includes("/api/v1/map/query")) {
        return jsonResponse({
          contractVersion: "cop-map-query-v1",
          generatedAt: "2026-05-19T08:00:00Z",
          query: {
            bbox: { east: 19.1, north: 51.2, south: 48.5, west: 12 },
            layerIds: ["reference.infrastructure.emergency"],
            limit: 5000
          },
          situation: {
            contractVersion: "cop-situation-source-v1",
            features: [
              {
                geometry: { coordinates: [17.3842, 50.1187], type: "Point" },
                id: "police-vrbno",
                properties: {
                  category: "police",
                  featureId: "security-police:vrbno",
                  label: "Policie ČR - Vrbno pod Pradědem",
                  layer: "ground",
                  layerId: "reference.infrastructure.emergency",
                  providerLayerId: "ground",
                  sourceId: "reference.infrastructure.emergency",
                  sourceName: "SIM search-data"
                },
                type: "Feature"
              }
            ],
            generatedAt: "2026-05-19T08:00:00Z",
            query: {
              bbox: { east: 19.1, north: 51.2, south: 48.5, west: 12 },
              layers: ["ground"],
              limit: 5000
            },
            source: {
              sourceId: "situation-data-api",
              sourceType: "PUBLIC_SITUATION_AGGREGATE"
            },
            sources: [],
            summary: {
              featureCount: 1,
              sourceCount: 1,
              staleFeatureCount: 0,
              warningCount: 0
            },
            warnings: []
          },
          summary: {
            featureCount: 1,
            layerCount: 1,
            warningCount: 0
          },
          warnings: []
        });
      }
      return jsonResponse({ items: [] });
    });
    vi.stubGlobal("fetch", fetchMock);

    render(<App />);
    await waitFor(() => expect(screen.getByTestId("cop-map")).toBeTruthy());
    await waitFor(() =>
      expect(fetchMock).toHaveBeenCalledWith(expect.stringContaining("/api/v1/map/catalog"), expect.any(Object))
    );
    await waitFor(
      () =>
        expect(
          fetchMock.mock.calls.some(
            ([url, options]) =>
              String(url).includes("/api/v1/map/query") &&
              typeof options === "object" &&
              options !== null &&
              "body" in options &&
              String(options.body).includes("public.weather.current")
          )
        ).toBe(true),
      { timeout: 2500 }
    );

    fireEvent.click(
      within(screen.getByRole("navigation", { name: "Situační pracovní plocha" })).getByRole("button", {
        name: "Chat"
      })
    );
    expect(screen.getByText("Integrovaný COP Chat")).toBeTruthy();

    act(() => {
      window.dispatchEvent(
        new MessageEvent("message", {
          data: encodeChatCenterLocation(50.1187, 17.3842, {
            category: "police",
            featureId: "security-police:vrbno",
            featureKind: "feature",
            label: "Policie ČR - Vrbno pod Pradědem",
            layerId: "reference.infrastructure.emergency",
            sourceName: "SIM search-data",
            sourceSystemIds: ["sim.search-data", "reference.infrastructure.emergency"],
            zoom: 16
          }),
          origin: window.location.origin
        })
      );
    });

    await waitFor(() => {
      expect(screen.getByTestId("cop-map").getAttribute("data-focus-view-request")).toBe("1");
    });
    expect(screen.getByTestId("cop-map").getAttribute("data-focus-center")).toBe("17.38420,50.11870");
    await waitFor(
      () =>
        expect(
          fetchMock.mock.calls.some(
            ([url, options]) =>
              String(url).includes("/api/v1/map/query") &&
              typeof options === "object" &&
              options !== null &&
              "body" in options &&
              String(options.body).includes("reference.infrastructure.emergency")
          )
        ).toBe(true),
      { timeout: 2500 }
    );
    await waitFor(() =>
      expect(screen.getByTestId("cop-map").getAttribute("data-selected-situation-feature-id")).toBe(
        "security-police:vrbno"
      )
    );
    expect(screen.getByText("Integrovaný COP Chat")).toBeTruthy();
  });

  it("does not enable unrelated SIM catalog layers from a broad chat map action source", async () => {
    const fetchMock = vi.fn(async (input: RequestInfo | URL, init?: RequestInit) => {
      const url = String(input);
      if (url.includes("/health/ready")) {
        return jsonResponse({ status: "ok", timestamp: "2026-05-19T08:00:00Z" });
      }
      if (url.includes("/api/v1/me/preferences")) {
        return jsonResponse({
          actor: {
            authMode: "lab",
            displayName: "Lab operator",
            subjectId: "lab",
            username: "lab"
          },
          alertPreferences: {},
          preferences: {},
          updatedAt: "2026-05-19T08:00:00Z"
        });
      }
      if (url.includes("/api/v1/map/catalog")) {
        return jsonResponse(testMapCatalogResponse());
      }
      if (url.includes("/api/v1/map/query")) {
        return jsonResponse(emptyMapQueryResponse(["public.weather.current"]));
      }
      if (url.includes("/api/v1/sources/health")) {
        return jsonResponse({ items: [] });
      }
      if (url.includes("/api/v1/sources")) {
        return jsonResponse({ items: [] });
      }
      if (url.includes("/api/v1/cop/tracks?includeSynthetic=true")) {
        return jsonResponse({ items: [] });
      }
      if (url.includes("/api/v1/cop/track-history?")) {
        return jsonResponse({ items: [] });
      }
      return jsonResponse({ items: [], init });
    });
    vi.stubGlobal("fetch", fetchMock);

    render(<App />);
    await waitFor(() => expect(screen.getByTestId("cop-map")).toBeTruthy());
    await waitFor(() =>
      expect(fetchMock).toHaveBeenCalledWith(expect.stringContaining("/api/v1/map/catalog"), expect.any(Object))
    );
    const callCountBeforeFocus = fetchMock.mock.calls.length;

    act(() => {
      window.dispatchEvent(
        new MessageEvent("message", {
          data: encodeChatCenterLocation(50.15077, 17.37303, {
            category: "weather",
            featureId: "weather:near-map-center",
            featureKind: "feature",
            label: "Weather near map center",
            sourceName: "sim.situation-data",
            sourceSystemIds: ["sim.situation-data"],
            zoom: 16
          }),
          origin: window.location.origin
        })
      );
    });

    await waitFor(() => {
      expect(screen.getByTestId("cop-map").getAttribute("data-focus-view-request")).toBe("1");
    });
    const mapQueryBodiesAfterFocus = fetchMock.mock.calls
      .slice(callCountBeforeFocus)
      .filter(([url]) => String(url).includes("/api/v1/map/query"))
      .map(([, options]) => String((options as RequestInit | undefined)?.body ?? ""));
    expect(mapQueryBodiesAfterFocus.some((body) => body.includes("reference.infrastructure.emergency"))).toBe(false);
  });

  it("closes embedded chat on mobile when chat sends a map focus action", async () => {
    installMatchMedia(true);
    const fetchMock = vi.fn(async (input: RequestInfo | URL, init?: RequestInit) => {
      const url = String(input);
      if (url.includes("/health/ready")) {
        return jsonResponse({ status: "ok", timestamp: "2026-05-19T08:00:00Z" });
      }
      if (url.includes("/api/v1/me/preferences")) {
        return jsonResponse({
          actor: {
            authMode: "lab",
            displayName: "Lab operator",
            subjectId: "lab",
            username: "lab"
          },
          alertPreferences: {},
          preferences: {},
          updatedAt: "2026-05-19T08:00:00Z"
        });
      }
      if (url.includes("/api/v1/map/catalog")) {
        return jsonResponse(testMapCatalogResponse());
      }
      if (url.includes("/api/v1/map/query")) {
        return jsonResponse(emptyMapQueryResponse(["reference.infrastructure.emergency"]));
      }
      if (url.includes("/api/v1/sources/health")) {
        return jsonResponse({ items: [] });
      }
      if (url.includes("/api/v1/sources")) {
        return jsonResponse({ items: [] });
      }
      if (url.includes("/api/v1/cop/tracks?includeSynthetic=true")) {
        return jsonResponse({ items: [] });
      }
      if (url.includes("/api/v1/cop/track-history?")) {
        return jsonResponse({ items: [] });
      }
      return jsonResponse({ items: [], init });
    });
    vi.stubGlobal("fetch", fetchMock);

    render(<App />);
    await waitFor(() => expect(screen.getByTestId("cop-map")).toBeTruthy());
    fireEvent.click(
      within(screen.getByRole("navigation", { name: "Mobilní navigace" })).getByRole("button", { name: "Chat" })
    );
    const chatFrame = screen.getByTitle("COP Chat");
    expect(chatFrame.closest("aside")?.getAttribute("aria-hidden")).toBe("false");

    act(() => {
      window.dispatchEvent(
        new MessageEvent("message", {
          data: encodeChatCenterLocation(50.1187, 17.3842, {
            category: "police",
            featureId: "security-police:vrbno",
            featureKind: "feature",
            label: "Policie ČR - Vrbno pod Pradědem",
            layerId: "reference.infrastructure.emergency",
            zoom: 16
          }),
          origin: window.location.origin
        })
      );
    });

    await waitFor(() => expect(screen.getByTestId("cop-map").getAttribute("data-focus-view-request")).toBe("1"));
    expect(screen.getByTestId("cop-map").getAttribute("data-focus-center")).toBe("17.38420,50.11870");
    expect(chatFrame.closest("aside")?.getAttribute("aria-hidden")).toBe("true");
  });

  it("keeps the embedded chat iframe mounted between panel opens", async () => {
    window.localStorage.setItem(
      "cop.chat.unread.v1",
      JSON.stringify(
        encodeChatSummary({
          syncState: "ready",
          totalUnread: 19,
          unreadRooms: [{ selection: "!other", title: "Other", unreadCount: 19 }]
        })
      )
    );
    const fetchMock = vi.fn(async (input: RequestInfo | URL, init?: RequestInit) => {
      const url = String(input);
      if (url.includes("/health/ready")) {
        return jsonResponse({ status: "ok", timestamp: "2026-05-19T08:00:00Z" });
      }
      if (url.includes("/api/v1/me/preferences")) {
        return jsonResponse({
          actor: {
            authMode: "lab",
            displayName: "Lab operator",
            subjectId: "lab",
            username: "lab"
          },
          alertPreferences: {},
          preferences: {},
          updatedAt: "2026-05-19T08:00:00Z"
        });
      }
      if (url.includes("/api/v1/map/catalog")) {
        return jsonResponse(testMapCatalogResponse());
      }
      if (url.includes("/api/v1/map/query")) {
        return jsonResponse(emptyMapQueryResponse(["public.weather.current"]));
      }
      if (url.includes("/api/v1/sources/health")) {
        return jsonResponse({ items: [] });
      }
      if (url.includes("/api/v1/sources")) {
        return jsonResponse({ items: [] });
      }
      if (url.includes("/api/v1/cop/tracks?includeSynthetic=true")) {
        return jsonResponse({ items: [] });
      }
      if (url.includes("/api/v1/cop/track-history?")) {
        return jsonResponse({ items: [] });
      }
      return jsonResponse({ items: [], init });
    });
    vi.stubGlobal("fetch", fetchMock);

    render(<App />);
    await waitFor(() => expect(screen.getByTestId("cop-map")).toBeTruthy());
    await waitFor(() => expect(document.querySelector("iframe.embedded-chat-frame")).toBeTruthy());

    const firstFrame = document.querySelector("iframe.embedded-chat-frame");
    expect(firstFrame).toBeTruthy();
    if (!firstFrame) {
      throw new Error("Embedded chat iframe was not mounted.");
    }
    expect(firstFrame.getAttribute("allow")).toBe("microphone");
    expect(document.querySelector(".nav-unread-badge")).toBeNull();
    act(() => {
      window.dispatchEvent(
        new MessageEvent("message", {
          source: window,
          origin: window.location.origin,
          data: encodeChatSummary({ syncState: "ready", totalUnread: 99, unreadRooms: [] })
        })
      );
    });
    expect(document.querySelector(".nav-unread-badge")).toBeNull();
    expect(firstFrame?.closest("aside")?.getAttribute("aria-hidden")).toBe("true");
    const postMessage = vi.fn();
    Object.defineProperty(firstFrame, "contentWindow", { configurable: true, value: { postMessage } });

    act(() => {
      window.dispatchEvent(
        new MessageEvent("message", {
          source: (firstFrame as HTMLIFrameElement).contentWindow,
          data: encodeChatSummary({
            syncState: "ready",
            totalUnread: 2,
            unreadRooms: [
              {
                preview: "Potřebujeme čerpadlo",
                selection: "!ops:msg.zeleznalady.cz",
                title: "Povodeň",
                type: "group",
                unreadCount: 2
              }
            ]
          }),
          origin: window.location.origin
        })
      );
    });
    await waitFor(() => expect(document.querySelector(".nav-unread-badge")?.textContent).toBe("2"));

    const communicationButton = document.querySelector(
      'button.workspace-tab[title="Otevřít chat"]'
    ) as HTMLButtonElement | null;
    expect(communicationButton).toBeTruthy();
    if (!communicationButton) {
      throw new Error("Communication button was not rendered.");
    }
    fireEvent.click(communicationButton);
    expect(firstFrame?.closest("aside")?.getAttribute("aria-hidden")).toBe("false");
    expect(postMessage).toHaveBeenCalledWith(encodeChatSelect("!ops:msg.zeleznalady.cz"), window.location.origin);

    fireEvent.click(screen.getByTitle("Zavřít chat"));
    const hiddenFrame = document.querySelector("iframe.embedded-chat-frame");
    expect(hiddenFrame).toBe(firstFrame);
    expect(hiddenFrame?.closest("aside")?.getAttribute("aria-hidden")).toBe("true");

    fireEvent.click(communicationButton);
    const reopenedFrame = document.querySelector("iframe.embedded-chat-frame");
    expect(reopenedFrame).toBe(firstFrame);
    expect(reopenedFrame?.closest("aside")?.getAttribute("aria-hidden")).toBe("false");
    act(() => window.dispatchEvent(new Event("offline")));
    expect(screen.getByText(/Doručení zpráv není potvrzené/u)).toBeTruthy();
    expect(screen.queryByText("Zkusit znovu")).toBeNull();
    act(() => window.dispatchEvent(new Event("online")));
    expect(screen.queryByText(/Doručení zpráv není potvrzené/u)).toBeNull();
    expect(document.querySelector("iframe.embedded-chat-frame")).toBe(firstFrame);
  });

  it("keeps incoming call controls available if the mobile notification constructor throws", () => {
    const original = Object.getOwnPropertyDescriptor(window, "Notification");
    Object.defineProperty(window, "Notification", {
      configurable: true,
      value: class {
        static permission = "granted";
        constructor() {
          throw new TypeError("Use service worker");
        }
      }
    });
    try {
      const onOpen = vi.fn();
      expect(
        showHostIncomingVoiceCallNotification(
          encodeChatVoiceCall({ callId: "a", direction: "incoming", phase: "ringing", roomId: "!a" }),
          onOpen
        )
      ).toBeUndefined();
      expect(onOpen).not.toHaveBeenCalled();
    } finally {
      if (original) Object.defineProperty(window, "Notification", original);
      else Reflect.deleteProperty(window, "Notification");
    }
  });

  it("shows an incoming call indicator outside chat and opens the call room", async () => {
    const fetchMock = vi.fn(async (input: RequestInfo | URL, init?: RequestInit) => {
      const url = String(input);
      if (url.includes("/health/ready")) {
        return jsonResponse({ status: "ok", timestamp: "2026-05-19T08:00:00Z" });
      }
      if (url.includes("/api/v1/me/preferences")) {
        return jsonResponse({
          actor: {
            authMode: "lab",
            displayName: "Lab operator",
            subjectId: "lab",
            username: "lab"
          },
          alertPreferences: {},
          preferences: {},
          updatedAt: "2026-05-19T08:00:00Z"
        });
      }
      if (url.includes("/api/v1/map/catalog")) {
        return jsonResponse(testMapCatalogResponse());
      }
      if (url.includes("/api/v1/map/query")) {
        return jsonResponse(emptyMapQueryResponse(["public.weather.current"]));
      }
      if (url.includes("/api/v1/sources/health")) {
        return jsonResponse({ items: [] });
      }
      if (url.includes("/api/v1/sources")) {
        return jsonResponse({ items: [] });
      }
      if (url.includes("/api/v1/cop/tracks?includeSynthetic=true")) {
        return jsonResponse({ items: [] });
      }
      if (url.includes("/api/v1/cop/track-history?")) {
        return jsonResponse({ items: [] });
      }
      return jsonResponse({ items: [], init });
    });
    vi.stubGlobal("fetch", fetchMock);

    render(<App />);
    await waitFor(() => expect(screen.getByTestId("cop-map")).toBeTruthy());
    await waitFor(() => expect(document.querySelector("iframe.embedded-chat-frame")).toBeTruthy());

    const firstFrame = document.querySelector("iframe.embedded-chat-frame");
    expect(firstFrame).toBeTruthy();
    if (!firstFrame) {
      throw new Error("Embedded chat iframe was not mounted.");
    }
    expect(firstFrame.closest("aside")?.getAttribute("aria-hidden")).toBe("true");
    const postMessage = vi.fn();
    Object.defineProperty(firstFrame, "contentWindow", { configurable: true, value: { postMessage } });

    act(() => {
      window.dispatchEvent(
        new MessageEvent("message", {
          source: (firstFrame as HTMLIFrameElement).contentWindow,
          data: encodeChatVoiceCall({
            callId: "call-1",
            direction: "incoming",
            phase: "ringing",
            roomId: "!ops:msg.zeleznalady.cz",
            title: "COP Operator"
          }),
          origin: window.location.origin
        })
      );
    });

    expect(await screen.findByText("Příchozí hlasový hovor")).toBeTruthy();
    const communicationButton = document.querySelector(
      'button.workspace-tab[title="Příchozí hlasový hovor"]'
    ) as HTMLButtonElement | null;
    expect(communicationButton).toBeTruthy();

    fireEvent.click(screen.getByText("Přijmout"));
    expect(firstFrame.closest("aside")?.getAttribute("aria-hidden")).toBe("false");
    await waitFor(() =>
      expect(postMessage).toHaveBeenCalledWith(encodeChatSelect("!ops:msg.zeleznalady.cz"), window.location.origin)
    );
    expect(postMessage).toHaveBeenCalledWith(
      encodeChatVoiceCallCommand({
        action: "answer",
        callId: "call-1",
        roomId: "!ops:msg.zeleznalady.cz"
      }),
      window.location.origin
    );
  });

  it("requests an emergency route when chat sends a route map action", async () => {
    const getCurrentPosition = vi.fn((success: PositionCallback) => {
      success({
        coords: {
          accuracy: 15,
          altitude: null,
          altitudeAccuracy: null,
          heading: null,
          latitude: 50.12952,
          longitude: 17.36285,
          speed: null
        },
        timestamp: Date.parse("2026-05-19T08:00:00Z")
      } as GeolocationPosition);
    });
    Object.defineProperty(navigator, "geolocation", {
      configurable: true,
      value: { getCurrentPosition }
    });

    const fetchMock = vi.fn(async (input: RequestInfo | URL, init?: RequestInit) => {
      const url = String(input);
      if (url.includes("/health/ready")) {
        return jsonResponse({ status: "ok", timestamp: "2026-05-19T08:00:00Z" });
      }
      if (url.includes("/api/v1/me/preferences")) {
        return jsonResponse({
          actor: {
            authMode: "lab",
            displayName: "Lab operator",
            subjectId: "lab",
            username: "lab"
          },
          alertPreferences: {},
          preferences: {},
          updatedAt: "2026-05-19T08:00:00Z"
        });
      }
      if (url.includes("/api/v1/map/catalog")) {
        return jsonResponse(testMapCatalogResponse());
      }
      if (url.includes("/api/v1/routing/alternatives")) {
        return jsonResponse({
          contractVersion: "sim-emergency-routing-v1",
          features: [
            {
              geometry: {
                coordinates: [
                  [17.36285, 50.12952],
                  [17.37303, 50.15077]
                ],
                type: "LineString"
              },
              properties: { label: "Primární zásahová trasa", role: "primary", routeId: "primary" },
              type: "Feature"
            },
            {
              geometry: {
                coordinates: [
                  [17.36285, 50.12952],
                  [17.365, 50.142],
                  [17.37303, 50.15077]
                ],
                type: "LineString"
              },
              properties: { label: "Alternativa přes sever", rank: 2, role: "alternative", routeId: "alternative" },
              type: "Feature"
            }
          ],
          generatedAt: "2026-05-19T08:00:00Z",
          providerId: "sim.situation-data.routing",
          quality: { confidence: 0.88, engine: "valhalla", mode: "engine_route" },
          routes: [
            {
              distanceM: 2500,
              durationSeconds: 420,
              quality: { confidence: 0.88, engine: "valhalla", mode: "engine_route" },
              rank: 1,
              routeId: "primary",
              traffic: {
                delayPenaltySeconds: 90,
                incidentCount: 1,
                incidentsOnRoute: [{ id: "closure-1", location: { lat: 50.14, lon: 17.37 }, type: "closure" }],
                sourceStatus: "ok"
              },
              warnings: []
            },
            {
              distanceM: 3400,
              durationSeconds: 600,
              elevation: { gainM: 64, maxM: 590, minM: 516 },
              elevationProfile: [
                { distanceM: 0, elevationM: 516 },
                { distanceM: 1800, elevationM: 590 },
                { distanceM: 3400, elevationM: 535 }
              ],
              hazardsOnRoute: [{ label: "Nízká průjezdnost", severity: "medium" }],
              quality: { confidence: 0.8, engine: "valhalla", mode: "engine_route" },
              rank: 2,
              routeId: "alternative",
              traffic: {
                delayPenaltySeconds: 0,
                incidentCount: 0,
                incidentsOnRoute: [],
                sourceStatus: "ok"
              },
              warnings: ["Alternative route generated by applying Valhalla linear_cost_factors=2."],
              weatherOnRoute: { condition: "déšť", temperatureC: 9 }
            }
          ],
          traffic: {
            incidentCount: 1,
            limitations: ["Hard exclusion uses Valhalla exclude_locations only for closure-like candidates."],
            sourceStatus: "ok"
          },
          warnings: []
        });
      }
      if (url.includes("/api/v1/map/query")) {
        return jsonResponse(emptyMapQueryResponse(["reference.infrastructure.emergency"]));
      }
      if (url.includes("/api/v1/sources/health")) {
        return jsonResponse({ items: [] });
      }
      if (url.includes("/api/v1/sources")) {
        return jsonResponse({ items: [] });
      }
      if (url.includes("/api/v1/cop/tracks?includeSynthetic=true")) {
        return jsonResponse({ items: [] });
      }
      if (url.includes("/api/v1/cop/track-history?")) {
        return jsonResponse({ items: [] });
      }
      return jsonResponse({ items: [] });
    });
    vi.stubGlobal("fetch", fetchMock);

    render(<App />);
    await waitFor(() => expect(screen.getByTestId("cop-map")).toBeTruthy());
    await waitFor(() =>
      expect(fetchMock).toHaveBeenCalledWith(expect.stringContaining("/api/v1/map/catalog"), expect.any(Object))
    );
    await waitFor(
      () =>
        expect(
          fetchMock.mock.calls.some(
            ([url, options]) =>
              String(url).includes("/api/v1/map/query") &&
              typeof options === "object" &&
              options !== null &&
              "body" in options &&
              String(options.body).includes("public.weather.current")
          )
        ).toBe(true),
      { timeout: 2500 }
    );
    await act(async () => {
      await Promise.resolve();
    });
    expect(getCurrentPosition).toHaveBeenCalled();

    await act(async () => {
      window.dispatchEvent(
        new MessageEvent("message", {
          data: encodeChatCenterLocation(50.15077, 17.37303, {
            action: "route",
            category: "flood",
            featureId: "safety:dcf33fc1bc7fff2a7c66cad3",
            featureKind: "feature",
            label: "Mnichov - Černá Opava",
            layerId: "reference.infrastructure.emergency",
            zoom: 16
          }),
          origin: window.location.origin
        })
      );
    });

    await waitFor(() => expect(screen.getByTestId("cop-map").getAttribute("data-focus-view-request")).toBe("1"));
    await waitFor(() =>
      expect(fetchMock.mock.calls.some(([url]) => String(url).includes("/api/v1/routing/alternatives"))).toBe(true)
    );
    const routeCall = fetchMock.mock.calls.find(([url]) => String(url).includes("/api/v1/routing/alternatives"));
    const routeBody = JSON.parse(String((routeCall?.[1] as RequestInit | undefined)?.body));
    expect(routeBody).toMatchObject({
      alternatives: 2,
      avoid: ["road_closure"],
      from: { lat: 50.12952, lon: 17.36285 },
      includeSteps: true,
      profileId: "emergency_vehicle",
      to: { label: "Mnichov - Černá Opava", lat: 50.15077, lon: 17.37303 }
    });
    await waitFor(() =>
      expect(screen.getByTestId("cop-map").getAttribute("data-emergency-route-status")).toBe("ready")
    );
    expect(screen.getByTestId("cop-map").getAttribute("data-emergency-route-features")).toBe("2");
    expect(screen.getByTestId("cop-map").getAttribute("data-emergency-route-message")).toContain(
      "Zásahová trasa: 2.5 km"
    );
    expect(screen.getByTestId("cop-map").getAttribute("data-emergency-route-message")).not.toContain(
      "Hard exclusion uses Valhalla exclude_locations"
    );
    const routeCallCount = fetchMock.mock.calls.filter(([url]) =>
      String(url).includes("/api/v1/routing/alternatives")
    ).length;
    fireEvent.click(screen.getByTestId("map-activate-alt-route"));
    await waitFor(() =>
      expect(screen.getByTestId("cop-map").getAttribute("data-emergency-route-message")).toContain(
        "Zásahová trasa: 3.4 km"
      )
    );
    expect(fetchMock.mock.calls.filter(([url]) => String(url).includes("/api/v1/routing/alternatives"))).toHaveLength(
      routeCallCount
    );
  });

  it.each([
    [422, "ROUTING_LOCATION_NOT_ROUTABLE", "Začátek nebo cíl nelze napojit na trasu."],
    [422, "ROUTING_REQUIREMENTS_UNAVAILABLE", "Pro zadané body a omezení nelze najít trasu."],
    [429, "RATE_LIMITED", "Požadavků je příliš mnoho."],
    [503, "GRAPH_STALE", "Výpočet trasy je dočasně nedostupný."]
  ] as const)("explains %s %s without starting navigation", async (status, code, message) => {
    const getCurrentPosition = vi.fn((success: PositionCallback) =>
      success({
        coords: { accuracy: 10, latitude: 50, longitude: 15 },
        timestamp: Date.now()
      } as GeolocationPosition)
    );
    Object.defineProperty(navigator, "geolocation", { configurable: true, value: { getCurrentPosition } });
    const fetchMock = vi.fn(async (input: RequestInfo | URL) => {
      const url = String(input);
      if (url.includes("/api/v1/routing/alternatives")) {
        return Response.json({ error: { code, message: "Internal detail" } }, { status });
      }
      if (url.includes("/api/v1/map/catalog")) return jsonResponse(testMapCatalogResponse());
      if (url.includes("/api/v1/map/query")) return jsonResponse(emptyMapQueryResponse([]));
      if (url.includes("/health/ready")) return jsonResponse({ status: "ok" });
      return jsonResponse({ items: [] });
    });
    vi.stubGlobal("fetch", fetchMock);
    render(<App />);
    fireEvent.click(await screen.findByTestId("map-start-navigation"));
    const dialog = await screen.findByRole("dialog");
    fireEvent.click(within(dialog).getByRole("button", { name: /Auto/u }));
    expect((await within(dialog).findByRole("alert")).textContent).toContain(message);
    expect(dialog.textContent).not.toContain("Internal detail");
    expect(screen.getByTestId("cop-map").getAttribute("data-emergency-route-status")).toBe("error");
    expect(fetchMock.mock.calls.filter(([url]) => String(url).includes("/routing/alternatives"))).toHaveLength(1);
  });

  it("starts car navigation from a map navigation action", async () => {
    installMatchMedia(false);
    const getCurrentPosition = vi.fn((success: PositionCallback) => {
      success({
        coords: {
          accuracy: 9,
          altitude: null,
          altitudeAccuracy: null,
          heading: null,
          latitude: 50.12952,
          longitude: 17.36285,
          speed: null
        },
        timestamp: Date.now()
      } as GeolocationPosition);
    });
    Object.defineProperty(navigator, "geolocation", {
      configurable: true,
      value: { getCurrentPosition }
    });

    const fetchMock = vi.fn(async (input: RequestInfo | URL, init?: RequestInit) => {
      const url = String(input);
      if (url.includes("/health/ready")) {
        return jsonResponse({ status: "ok", timestamp: "2026-05-19T08:00:00Z" });
      }
      if (url.includes("/api/v1/me/preferences")) {
        return jsonResponse({
          actor: {
            authMode: "lab",
            displayName: "Lab operator",
            subjectId: "lab",
            username: "lab"
          },
          alertPreferences: {},
          preferences: {},
          updatedAt: "2026-05-19T08:00:00Z"
        });
      }
      if (url.includes("/api/v1/map/catalog")) {
        return jsonResponse(testMapCatalogResponse());
      }
      if (url.includes("/api/v1/routing/alternatives")) {
        return jsonResponse({
          contractVersion: "sim-emergency-routing-v1",
          features: [
            {
              geometry: {
                coordinates: [
                  [17.36285, 50.12952],
                  [17.37303, 50.15077]
                ],
                type: "LineString"
              },
              properties: { label: "Navigace autem", role: "primary", routeId: "primary" },
              type: "Feature"
            }
          ],
          generatedAt: "2026-05-19T08:00:00Z",
          providerId: "sim.situation-data.routing",
          quality: { confidence: 0.91, engine: "valhalla", mode: "engine_route" },
          routes: [
            {
              distanceM: 2500,
              durationSeconds: 420,
              steps: [{ instruction: "Pokračujte po silnici k cíli." }],
              quality: { confidence: 0.91, engine: "valhalla", mode: "engine_route" },
              rank: 1,
              routeId: "primary",
              warnings: []
            }
          ],
          warnings: []
        });
      }
      if (url.includes("/api/v1/map/query")) {
        return jsonResponse(emptyMapQueryResponse(["public.weather.current"]));
      }
      if (url.includes("/api/v1/sources/health")) {
        return jsonResponse({ items: [] });
      }
      if (url.includes("/api/v1/sources")) {
        return jsonResponse({ items: [] });
      }
      if (url.includes("/api/v1/cop/tracks?includeSynthetic=true")) {
        return jsonResponse({
          items: [
            {
              affiliation: "FRIEND",
              confidence: 0.9,
              domain: "LAND",
              objectId: "GROUND_UNIT-1",
              objectType: "VEHICLE",
              position: { lat: 50.15077, lon: 17.37303 },
              status: "ACTIVE"
            }
          ]
        });
      }
      if (url.includes("/api/v1/cop/track-history?")) {
        return jsonResponse({ items: [] });
      }
      return jsonResponse({ items: [], init });
    });
    vi.stubGlobal("fetch", fetchMock);

    render(<App />);
    fireEvent.click(await screen.findByTestId("map-start-navigation"));
    const profileDialog = await screen.findByRole("dialog");
    expect(profileDialog.classList.contains("navigation-profile-dialog")).toBe(true);
    expect(profileDialog.querySelector(".navigation-profile-scroll")).toBeTruthy();
    fireEvent.click(await screen.findByRole("button", { name: /Auto/ }));

    await waitFor(() =>
      expect(fetchMock.mock.calls.some(([url]) => String(url).includes("/api/v1/routing/alternatives"))).toBe(true)
    );
    const routeCall = fetchMock.mock.calls.find(([url]) => String(url).includes("/api/v1/routing/alternatives"));
    const routeBody = JSON.parse(String((routeCall?.[1] as RequestInit | undefined)?.body));
    expect(routeBody).toMatchObject({
      alternatives: 2,
      avoid: ["road_closure"],
      from: { lat: 50.12952, lon: 17.36285 },
      includeSteps: true,
      includeRoadAttributes: true,
      profileId: "car",
      to: { label: "GROUND_UNIT-1", lat: 50.15077, lon: 17.37303 }
    });
    const browserUrls = fetchMock.mock.calls.map(([url]) => String(url));
    expect(browserUrls.some((url) => /sim\.example|valhalla|:5020/u.test(url))).toBe(false);
    expect(browserUrls.filter((url) => url.includes("routing")).every((url) => url.includes("/api/v1/routing/"))).toBe(
      true
    );
    await waitFor(() => expect(screen.getByLabelText("Navigace")).toBeTruthy());
    expect(screen.getByText("Navigace autem")).toBeTruthy();
    expect(screen.getByText("Pokračujte po silnici k cíli.")).toBeTruthy();

    fireEvent.click(screen.getByRole("button", { name: /Přepočítat/ }));

    await waitFor(() =>
      expect(fetchMock.mock.calls.filter(([url]) => String(url).includes("/api/v1/routing/alternatives"))).toHaveLength(
        2
      )
    );
    const rerouteCall = fetchMock.mock.calls.filter(([url]) => String(url).includes("/api/v1/routing/alternatives"))[1];
    const rerouteBody = JSON.parse(String((rerouteCall?.[1] as RequestInit | undefined)?.body));
    expect(rerouteBody).toMatchObject({
      alternatives: 2,
      avoid: ["road_closure"],
      from: { lat: 50.12952, lon: 17.36285 },
      includeSteps: true,
      profileId: "car",
      to: { label: "GROUND_UNIT-1", lat: 50.15077, lon: 17.37303 }
    });
  });

  it("suspends navigation on GPS loss and ignores a late automatic reroute after stop", async () => {
    installMatchMedia(false);
    let update: PositionCallback;
    let fail: PositionErrorCallback;
    const clearWatch = vi.fn();
    let time = Date.now();
    vi.spyOn(Date, "now").mockImplementation(() => time);
    const position = (longitude: number, accuracy = 6) =>
      ({ coords: { latitude: 50, longitude, accuracy }, timestamp: time }) as GeolocationPosition;
    const watchPosition = vi.fn((next: PositionCallback, error: PositionErrorCallback) => {
      update = next;
      fail = error;
      return 23;
    });
    Object.defineProperty(navigator, "geolocation", {
      configurable: true,
      value: { getCurrentPosition: (next: PositionCallback) => next(position(14)), watchPosition, clearWatch }
    });
    let finish!: (response: Response) => void;
    const route = {
      routes: [
        {
          routeId: "r",
          rank: 1,
          steps: [
            { beginShapeIndex: 0, endShapeIndex: 1, instructionLocalized: { cs: "Začněte na sever." } },
            { beginShapeIndex: 1, endShapeIndex: 2, instructionLocalized: { cs: "Zahněte vpravo." } }
          ]
        }
      ],
      features: [
        {
          geometry: {
            type: "LineString",
            coordinates: [
              [14, 50],
              [14, 50.02],
              [14, 50.03]
            ]
          },
          properties: { role: "primary", routeId: "r" }
        }
      ],
      warnings: []
    };
    const requests: unknown[] = [];
    vi.stubGlobal(
      "fetch",
      vi.fn(async (input: RequestInfo | URL, init?: RequestInit) => {
        const url = String(input);
        if (url.includes("/api/v1/routing/alternatives")) {
          requests.push(JSON.parse(String(init?.body)));
          return requests.length === 1
            ? jsonResponse(route)
            : new Promise<Response>((resolve) => {
                finish = resolve;
              });
        }
        if (url.includes("/api/v1/map/catalog")) return jsonResponse(testMapCatalogResponse());
        if (url.includes("/api/v1/map/query")) return jsonResponse(emptyMapQueryResponse([]));
        if (url.includes("/health/ready")) return jsonResponse({ status: "ok" });
        return jsonResponse({ items: [] });
      })
    );
    render(<App />);
    fireEvent.click(await screen.findByTestId("map-start-navigation"));
    fireEvent.click(within(await screen.findByRole("dialog")).getByRole("button", { name: /Auto/u }));
    await screen.findByText("Začněte na sever.");
    const emit = (lon: number, accuracy = 7) =>
      act(() => {
        time += 4000;
        update(position(lon, accuracy));
      });
    act(() => fail({ code: 2 } as GeolocationPositionError));
    expect(screen.getByText("Čekám na přesnou polohu GPS")).toBeTruthy();
    expect(screen.queryByText(/v tunelu/)).toBeNull();
    emit(14.005, 100);
    expect(requests).toHaveLength(1);
    emit(14);
    emit(14.005);
    emit(14.005);
    expect(requests).toHaveLength(1);
    emit(14.005);
    expect(requests).toHaveLength(2);
    expect(requests[1]).toMatchObject({ from: { lat: 50, lon: 14.005 }, profileId: "car" });
    expect(watchPosition).toHaveBeenCalledTimes(1);
    fireEvent.click(screen.getByTitle("Ukončit navigaci"));
    expect(clearWatch).toHaveBeenCalledWith(23);
    await act(async () => finish(jsonResponse(route)));
    emit(14);
    expect(screen.queryByLabelText("Navigace")).toBeNull();
  });

  it("runs walking route, nearest-access and isochrone actions from a map point", async () => {
    installMatchMedia(false);
    const getCurrentPosition = vi.fn((success: PositionCallback) => {
      success({
        coords: {
          accuracy: 11,
          altitude: null,
          altitudeAccuracy: null,
          heading: null,
          latitude: 50.12952,
          longitude: 17.36285,
          speed: null
        },
        timestamp: Date.parse("2026-05-19T08:00:00Z")
      } as GeolocationPosition);
    });
    Object.defineProperty(navigator, "geolocation", {
      configurable: true,
      value: { getCurrentPosition }
    });

    const fetchMock = vi.fn(async (input: RequestInfo | URL, init?: RequestInit) => {
      const url = String(input);
      if (url.includes("/health/ready")) {
        return jsonResponse({ status: "ok", timestamp: "2026-05-19T08:00:00Z" });
      }
      if (url.includes("/api/v1/me/preferences")) {
        return jsonResponse({
          actor: { authMode: "lab", displayName: "Lab operator", subjectId: "lab", username: "lab" },
          alertPreferences: {},
          preferences: {},
          updatedAt: "2026-05-19T08:00:00Z"
        });
      }
      if (url.includes("/api/v1/map/catalog")) {
        return jsonResponse(testMapCatalogResponse());
      }
      if (url.includes("/api/v1/routing/profiles")) {
        return jsonResponse({
          profiles: [
            { profileId: "car" },
            { profileId: "emergency_vehicle" },
            { profileId: "large_emergency_vehicle" },
            { profileId: "offroad_4x4" },
            { profileId: "walking" },
            { profileId: "evacuation_walking" }
          ],
          warnings: []
        });
      }
      if (url.includes("/api/v1/routing/alternatives")) {
        return jsonResponse({
          features: [
            {
              geometry: {
                coordinates: [
                  [17.36285, 50.12952],
                  [17.37303, 50.15077]
                ],
                type: "LineString"
              },
              properties: { label: "Pěší trasa", rank: 1, role: "primary", routeId: "walk-primary" },
              type: "Feature"
            }
          ],
          quality: { confidence: 0.93, engine: "valhalla", mode: "engine_route" },
          routes: [{ distanceM: 1800, durationSeconds: 1100, rank: 1, routeId: "walk-primary" }],
          warnings: []
        });
      }
      if (url.includes("/api/v1/routing/nearest-access")) {
        return jsonResponse({
          features: [
            {
              geometry: { coordinates: [17.371, 50.149], type: "Point" },
              properties: { label: "Přístup", role: "access" },
              type: "Feature"
            }
          ],
          warnings: []
        });
      }
      if (url.includes("/api/v1/routing/isochrone")) {
        return jsonResponse({
          features: [
            {
              geometry: {
                coordinates: [
                  [
                    [17.36, 50.14],
                    [17.38, 50.14],
                    [17.38, 50.16],
                    [17.36, 50.14]
                  ]
                ],
                type: "Polygon"
              },
              properties: { label: "15 min", role: "isochrone" },
              type: "Feature"
            }
          ],
          warnings: []
        });
      }
      if (url.includes("/api/v1/map/query")) {
        return jsonResponse(emptyMapQueryResponse(["public.weather.current"]));
      }
      if (url.includes("/api/v1/sources/health")) {
        return jsonResponse({ items: [] });
      }
      if (url.includes("/api/v1/sources")) {
        return jsonResponse({ items: [] });
      }
      if (url.includes("/api/v1/cop/tracks?includeSynthetic=true")) {
        return jsonResponse({ items: [] });
      }
      if (url.includes("/api/v1/cop/track-history?")) {
        return jsonResponse({ items: [] });
      }
      return jsonResponse({ items: [] });
    });
    vi.stubGlobal("fetch", fetchMock);

    render(<App />);
    fireEvent.click(await screen.findByTestId("map-request-route-walking"));

    await waitFor(() =>
      expect(fetchMock.mock.calls.some(([url]) => String(url).includes("/api/v1/routing/alternatives"))).toBe(true)
    );
    const walkingCall = fetchMock.mock.calls.find(([url]) => String(url).includes("/api/v1/routing/alternatives"));
    expect(JSON.parse(String((walkingCall?.[1] as RequestInit | undefined)?.body))).toMatchObject({
      alternatives: 2,
      avoid: [],
      includeSteps: true,
      profileId: "walking"
    });

    fireEvent.click(screen.getByTestId("map-request-nearest-access"));
    await waitFor(() =>
      expect(fetchMock.mock.calls.some(([url]) => String(url).includes("/api/v1/routing/nearest-access"))).toBe(true)
    );
    const nearestCall = fetchMock.mock.calls.find(([url]) => String(url).includes("/api/v1/routing/nearest-access"));
    expect(JSON.parse(String((nearestCall?.[1] as RequestInit | undefined)?.body))).toMatchObject({
      point: { label: "GROUND_UNIT-1", lat: 50.15077, lon: 17.37303 },
      profileId: "offroad_4x4"
    });

    fireEvent.click(screen.getByTestId("map-request-isochrone"));
    await waitFor(() =>
      expect(fetchMock.mock.calls.some(([url]) => String(url).includes("/api/v1/routing/isochrone"))).toBe(true)
    );
    const isochroneCall = fetchMock.mock.calls.find(([url]) => String(url).includes("/api/v1/routing/isochrone"));
    expect(JSON.parse(String((isochroneCall?.[1] as RequestInit | undefined)?.body))).toMatchObject({
      profileId: "walking",
      rangeSeconds: 900
    });
  });

  it("clears a previous emergency route when chat sends a plain map focus action", async () => {
    const getCurrentPosition = vi.fn((success: PositionCallback) => {
      success({
        coords: {
          accuracy: 15,
          altitude: null,
          altitudeAccuracy: null,
          heading: null,
          latitude: 50.12952,
          longitude: 17.36285,
          speed: null
        },
        timestamp: Date.parse("2026-05-19T08:00:00Z")
      } as GeolocationPosition);
    });
    Object.defineProperty(navigator, "geolocation", {
      configurable: true,
      value: { getCurrentPosition }
    });

    const fetchMock = vi.fn(async (input: RequestInfo | URL, init?: RequestInit) => {
      const url = String(input);
      if (url.includes("/health/ready")) {
        return jsonResponse({ status: "ok", timestamp: "2026-05-19T08:00:00Z" });
      }
      if (url.includes("/api/v1/me/preferences")) {
        return jsonResponse({
          actor: {
            authMode: "lab",
            displayName: "Lab operator",
            subjectId: "lab",
            username: "lab"
          },
          alertPreferences: {},
          preferences: {},
          updatedAt: "2026-05-19T08:00:00Z"
        });
      }
      if (url.includes("/api/v1/map/catalog")) {
        return jsonResponse(testMapCatalogResponse());
      }
      if (url.includes("/api/v1/routing/alternatives")) {
        return jsonResponse({
          contractVersion: "sim-emergency-routing-v1",
          features: [
            {
              geometry: {
                coordinates: [
                  [17.36285, 50.12952],
                  [17.37303, 50.15077]
                ],
                type: "LineString"
              },
              properties: { label: "Primární zásahová trasa", role: "primary", routeId: "primary" },
              type: "Feature"
            }
          ],
          generatedAt: "2026-05-19T08:00:00Z",
          providerId: "sim.situation-data.routing",
          quality: { confidence: 0.88, engine: "valhalla", mode: "engine_route" },
          routes: [
            {
              distanceM: 2500,
              durationSeconds: 420,
              quality: { confidence: 0.88, engine: "valhalla", mode: "engine_route" },
              rank: 1,
              routeId: "primary",
              warnings: []
            }
          ],
          warnings: []
        });
      }
      if (url.includes("/api/v1/map/query")) {
        return jsonResponse(emptyMapQueryResponse(["reference.infrastructure.emergency"]));
      }
      if (url.includes("/api/v1/sources/health")) {
        return jsonResponse({ items: [] });
      }
      if (url.includes("/api/v1/sources")) {
        return jsonResponse({ items: [] });
      }
      if (url.includes("/api/v1/cop/tracks?includeSynthetic=true")) {
        return jsonResponse({ items: [] });
      }
      if (url.includes("/api/v1/cop/track-history?")) {
        return jsonResponse({ items: [] });
      }
      return jsonResponse({ items: [] });
    });
    vi.stubGlobal("fetch", fetchMock);

    render(<App />);
    await waitFor(() => expect(screen.getByTestId("cop-map")).toBeTruthy());

    await act(async () => {
      window.dispatchEvent(
        new MessageEvent("message", {
          data: encodeChatCenterLocation(50.15077, 17.37303, {
            action: "route",
            featureId: "safety:dcf33fc1bc7fff2a7c66cad3",
            featureKind: "feature",
            label: "Mnichov - Černá Opava",
            layerId: "reference.infrastructure.emergency",
            zoom: 16
          }),
          origin: window.location.origin
        })
      );
    });
    await waitFor(() =>
      expect(screen.getByTestId("cop-map").getAttribute("data-emergency-route-status")).toBe("ready")
    );
    expect(screen.getByTestId("cop-map").getAttribute("data-emergency-route-features")).toBe("1");

    act(() => {
      window.dispatchEvent(
        new MessageEvent("message", {
          data: encodeChatCenterLocation(50.1187, 17.3842, {
            featureId: "security-police:vrbno",
            featureKind: "feature",
            label: "Policie ČR - Vrbno pod Pradědem",
            layerId: "reference.infrastructure.emergency",
            zoom: 16
          }),
          origin: window.location.origin
        })
      );
    });

    await waitFor(() =>
      expect(screen.getByTestId("cop-map").getAttribute("data-focus-center")).toBe("17.38420,50.11870")
    );
    expect(screen.getByTestId("cop-map").getAttribute("data-emergency-route-status")).toBe("idle");
    expect(screen.getByTestId("cop-map").getAttribute("data-emergency-route-features")).toBe("0");
    expect(screen.getByTestId("cop-map").getAttribute("data-emergency-route-message")).toBe("");
    expect(fetchMock.mock.calls.filter(([url]) => String(url).includes("/api/v1/routing/alternatives"))).toHaveLength(
      1
    );
  });

  it("initializes the map from standalone chat COP focus URL parameters", async () => {
    window.history.replaceState(
      null,
      "",
      "/?copLat=50.1187&copLon=17.3842&copZoom=16&copLabel=Policie&copFeatureKind=feature&copFeatureId=security-police%3Avrbno&copLayerId=reference.infrastructure.emergency"
    );
    vi.stubGlobal(
      "fetch",
      vi.fn(async (input: RequestInfo | URL) => {
        const url = String(input);
        if (url.includes("/health/ready")) {
          return jsonResponse({ status: "ok", timestamp: "2026-05-19T08:00:00Z" });
        }
        if (url.includes("/api/v1/me/preferences")) {
          return jsonResponse({
            actor: {
              authMode: "lab",
              displayName: "Lab operator",
              subjectId: "lab",
              username: "lab"
            },
            alertPreferences: {},
            preferences: {},
            updatedAt: "2026-05-19T08:00:00Z"
          });
        }
        if (url.includes("/api/v1/map/catalog")) {
          return jsonResponse(testMapCatalogResponse());
        }
        if (url.includes("/api/v1/map/query")) {
          return jsonResponse(emptyMapQueryResponse(["reference.infrastructure.emergency"]));
        }
        return jsonResponse({ items: [] });
      })
    );

    render(<App />);
    await waitFor(() => expect(screen.getByTestId("cop-map")).toBeTruthy());

    expect(screen.getByTestId("cop-map").getAttribute("data-focus-center")).toBe("17.38420,50.11870");
  });

  it("opens mobile chat without duplicate host chrome", async () => {
    const restoreMatchMedia = installMatchMedia(true);
    const fetchMock = vi.fn(async (input: RequestInfo | URL, init?: RequestInit) => {
      const url = String(input);
      if (url.includes("/health/ready")) {
        return jsonResponse({ status: "ok", timestamp: "2026-05-19T08:00:00Z" });
      }
      if (url.includes("/api/v1/me/preferences")) {
        return jsonResponse({
          actor: {
            authMode: "lab",
            displayName: "Lab operator",
            subjectId: "lab",
            username: "lab"
          },
          alertPreferences: {},
          preferences: {},
          updatedAt: "2026-05-19T08:00:00Z"
        });
      }
      if (url.includes("/api/v1/map/catalog")) {
        return jsonResponse(testMapCatalogResponse());
      }
      if (url.includes("/api/v1/map/features")) {
        return jsonResponse(emptyMapQueryResponse([]));
      }
      return jsonResponse({ init, items: [] });
    });

    try {
      vi.stubGlobal("fetch", fetchMock);
      render(<App />);

      await waitFor(() => expect(screen.getByTestId("cop-map")).toBeTruthy());
      fireEvent.click(screen.getAllByRole("button", { name: /Chat/u }).at(-1)!);

      await waitFor(() => expect(screen.getByTitle("COP Chat")).toBeTruthy());
      expect(screen.queryByText("Integrovaný COP Chat")).toBeNull();
      expect(screen.queryByTitle("Zavřít chat")).toBeNull();
    } finally {
      restoreMatchMedia();
    }
  });

  it("shows Košík warnings from a link, reopens their mobile detail and preserves the usual area", async () => {
    const restoreMatchMedia = installMatchMedia(true);
    const linkedPlace = { lat: 50.318253, lon: 15.13405 };
    const usualPlace = { label: "Brno", lat: 49.1951, lon: 16.6068, source: "place" } as const;
    window.history.replaceState(null, "", "/?copLat=50.318253&copLon=15.134050&copZoom=13&copLabel=Ko%C5%A1%C3%ADk");
    Object.defineProperty(navigator, "geolocation", { configurable: true, value: undefined });
    writeWatchedSafetyLocation(usualPlace, "anonymous");
    writeWatchedSafetyLocation(usualPlace, "lab");
    const safetyQueryCenters: Array<[number, number]> = [];
    const generatedAt = new Date().toISOString();
    const warning = {
      geometry: { coordinates: [linkedPlace.lon, linkedPlace.lat], type: "Point" },
      properties: {
        category: "weather",
        featureId: "local-warning-not-on-map",
        headline: "Modelová výstraha před větrem",
        layer: "weather_alerts",
        observedAt: generatedAt,
        recommendedAction: "Nevstupujte do lesa.",
        severity: "severe",
        sourceId: "chmi_alerts"
      },
      type: "Feature"
    };
    vi.stubGlobal(
      "fetch",
      vi.fn(async (input: RequestInfo | URL, init?: RequestInit) => {
        const url = String(input);
        if (url.includes("/api/v1/map/catalog")) {
          const catalog = testMapCatalogResponse() as { layers: unknown[] };
          return jsonResponse({
            ...catalog,
            layers: [
              ...catalog.layers,
              {
                audience: "public",
                defaultVisible: false,
                geometryTypes: ["Point"],
                groupId: "risks.weather",
                kind: "vector_features",
                label: "Meteorologické výstrahy",
                layerId: "public.safety.weather_alerts",
                query: { mode: "bbox", providerId: "sim.safety-data", providerLayerIds: ["weather_alerts"] },
                role: "reference",
                selectable: true,
                styleProfile: "safety-weather-alert-v1"
              }
            ]
          });
        }
        if (url.includes("/api/v1/map/query")) {
          const request = JSON.parse(String(init?.body ?? "{}")) as {
            bbox?: [number, number, number, number];
            layerIds?: string[];
            limit?: number;
          };
          const response = emptyMapQueryResponse(request.layerIds ?? []) as Record<string, unknown>;
          if (request.limit === 1000 && request.bbox && request.layerIds?.includes("public.safety.weather_alerts")) {
            const [west, south, east, north] = request.bbox;
            safetyQueryCenters.push([(west + east) / 2, (south + north) / 2]);
            return jsonResponse({
              ...response,
              safety: {
                contractVersion: "cop-safety-source-v1",
                features: [warning],
                generatedAt,
                query: { layers: ["weather_alerts"], limit: 1000 },
                source: { sourceId: "safety-data-api", sourceType: "PUBLIC_SAFETY_AGGREGATE" },
                sourceHealth: { evaluatedAt: generatedAt, health: "ONLINE" },
                sources: [{ enabled: true, sourceId: "chmi_alerts" }],
                summary: {
                  advisoryCount: 0,
                  criticalCount: 0,
                  featureCount: 1,
                  sourceCount: 1,
                  staleFeatureCount: 0,
                  warningCount: 1
                },
                type: "FeatureCollection",
                warnings: []
              }
            });
          }
          return jsonResponse(response);
        }
        if (url.includes("/health/ready")) return jsonResponse({ status: "ok", timestamp: generatedAt });
        return jsonResponse({ items: [] });
      })
    );

    try {
      render(<App />);
      fireEvent.click(await screen.findByRole("button", { name: /Zobrazit výstrahy v okolí.*Košík/u }));
      const openDetail = await screen.findByRole("button", { name: /Zobrazit detail výstrahy/u });
      expect(screen.getByText("Košík · místo z odkazu")).toBeTruthy();
      expect(safetyQueryCenters[0]?.[0]).toBeCloseTo(linkedPlace.lon, 2);
      expect(safetyQueryCenters[0]?.[1]).toBeCloseTo(linkedPlace.lat, 2);
      expect(screen.queryByTestId("map-situation-feature-local-warning-not-on-map")).toBeNull();
      openDetail.focus();
      fireEvent.click(openDetail);

      const detail = await screen.findByRole("dialog", { name: "Detail výstrahy" });
      expect(within(detail).getByText(warning.properties.headline, { selector: "strong" })).toBeTruthy();
      expect(within(detail).getAllByText(warning.properties.recommendedAction).length).toBeGreaterThan(0);
      expect(screen.getByTestId("cop-map").getAttribute("data-map-interaction-suspended")).toBe("true");
      const closeDetail = within(detail).getByRole("button", { name: "Zavřít panel" });
      expect(document.activeElement).toBe(closeDetail);
      fireEvent.keyDown(closeDetail, { key: "Escape" });
      expect(screen.queryByRole("dialog", { name: "Detail výstrahy" })).toBeNull();
      expect(document.activeElement).toBe(openDetail);
      fireEvent.click(openDetail);
      const reopened = await screen.findByRole("dialog", { name: "Detail výstrahy" });
      fireEvent.click(within(reopened).getByRole("button", { name: "Zavřít panel" }));

      fireEvent.click(screen.getByRole("button", { name: "Běžná oblast" }));
      expect(await screen.findByText("Brno · vybrané místo")).toBeTruthy();
      await waitFor(() => {
        expect(safetyQueryCenters.at(-1)?.[0]).toBeCloseTo(usualPlace.lon, 2);
        expect(safetyQueryCenters.at(-1)?.[1]).toBeCloseTo(usualPlace.lat, 2);
      });
      expect(screen.queryByRole("button", { name: /Zobrazit detail výstrahy/u })).toBeNull();
      expect(readWatchedSafetyLocation("anonymous")).toEqual(usualPlace);
      expect(readWatchedSafetyLocation("lab")).toEqual(usualPlace);
    } finally {
      restoreMatchMedia();
    }
  });

  it("opens the mobile detail sheet when a map object is selected", async () => {
    const restoreMatchMedia = installMatchMedia(true);
    const fetchMock = vi.fn(async (input: RequestInfo | URL) => {
      const url = String(input);
      if (url.includes("/health/ready")) {
        return jsonResponse({ status: "ok", timestamp: "2026-05-19T08:00:00Z" });
      }
      if (url.includes("/api/v1/me/preferences")) {
        return jsonResponse({
          actor: {
            authMode: "lab",
            displayName: "Lab operator",
            subjectId: "lab",
            username: "lab"
          },
          alertPreferences: {},
          preferences: {
            trackHistoryLimit: 120,
            trackHistoryWindowSeconds: 180
          },
          updatedAt: "2026-05-19T08:00:00Z"
        });
      }
      if (url.includes("/api/v1/map/catalog")) {
        return jsonResponse(testMapCatalogResponse());
      }
      if (url.includes("/api/v1/sources/health")) {
        return jsonResponse({ items: [] });
      }
      if (url.includes("/api/v1/sources")) {
        return jsonResponse({ items: [] });
      }
      if (url.includes("/api/v1/cop/tracks?includeSynthetic=true")) {
        return jsonResponse({
          items: [
            {
              affiliation: "FRIEND",
              confidence: 0.82,
              domain: "AIR",
              objectId: "AIR_SIM_UAV-0001",
              objectType: "UAV",
              position: {
                lat: 50.09,
                lon: 14.43
              },
              status: "ACTIVE",
              synthetic: true
            }
          ]
        });
      }
      if (url.includes("/api/v1/cop/track-history?")) {
        return jsonResponse({ items: [] });
      }
      return jsonResponse({ items: [] });
    });

    try {
      vi.stubGlobal("fetch", fetchMock);
      render(<App />);

      await waitFor(() => expect(screen.getByTestId("map-select-object-AIR_SIM_UAV-0001")).toBeTruthy());
      fireEvent.click(screen.getByTestId("map-select-object-AIR_SIM_UAV-0001"));

      const detailSheet = await screen.findByTestId("mobile-sheet-surface");
      expect(within(detailSheet).getByText("Detail objektu")).toBeTruthy();
      expect(within(detailSheet).getByText("Identita")).toBeTruthy();
      expect(within(detailSheet).getByText("Poloha")).toBeTruthy();
      expect(screen.getByTestId("cop-map").getAttribute("data-map-interaction-suspended")).toBe("true");
    } finally {
      restoreMatchMedia();
    }
  });

  it("opens the mobile detail sheet when an emergency route is selected", async () => {
    const restoreMatchMedia = installMatchMedia(true);
    const fetchMock = vi.fn(async (input: RequestInfo | URL) => {
      const url = String(input);
      if (url.includes("/health/ready")) {
        return jsonResponse({ status: "ok", timestamp: "2026-05-19T08:00:00Z" });
      }
      if (url.includes("/api/v1/me/preferences")) {
        return jsonResponse({
          actor: {
            authMode: "lab",
            displayName: "Lab operator",
            subjectId: "lab",
            username: "lab"
          },
          alertPreferences: {},
          preferences: {
            trackHistoryLimit: 120,
            trackHistoryWindowSeconds: 180
          },
          updatedAt: "2026-05-19T08:00:00Z"
        });
      }
      if (url.includes("/api/v1/map/catalog")) {
        return jsonResponse(testMapCatalogResponse());
      }
      if (url.includes("/api/v1/sources/health")) {
        return jsonResponse({ items: [] });
      }
      if (url.includes("/api/v1/sources")) {
        return jsonResponse({ items: [] });
      }
      if (url.includes("/api/v1/cop/tracks?includeSynthetic=true")) {
        return jsonResponse({ items: [] });
      }
      if (url.includes("/api/v1/cop/track-history?")) {
        return jsonResponse({ items: [] });
      }
      return jsonResponse({ items: [] });
    });

    try {
      vi.stubGlobal("fetch", fetchMock);
      render(<App />);

      await waitFor(() => expect(screen.getByTestId("map-select-route")).toBeTruthy());
      fireEvent.click(screen.getByTestId("map-select-route"));

      const detailSheet = await screen.findByTestId("mobile-sheet-surface");
      expect(within(detailSheet).getByText("Detail trasy")).toBeTruthy();
      expect(within(detailSheet).getByText("Alternativa 2")).toBeTruthy();
      expect(within(detailSheet).getByText("Délka")).toBeTruthy();
      expect(within(detailSheet).getByText("6.2 km")).toBeTruthy();
      expect(within(detailSheet).getByText("ETA")).toBeTruthy();
      expect(within(detailSheet).getByText("6 min")).toBeTruthy();
      expect(screen.getByTestId("cop-map").getAttribute("data-map-interaction-suspended")).toBe("true");
    } finally {
      restoreMatchMedia();
    }
  });

  it("keeps an empty connected map clean when no active tracks are present", async () => {
    const fetchMock = vi.fn(async (input: RequestInfo | URL) => {
      const url = String(input);
      if (url.includes("/health/ready")) {
        return jsonResponse({ status: "ok", timestamp: "2026-05-19T08:00:00Z" });
      }
      if (url.includes("/api/v1/me/preferences")) {
        return jsonResponse({
          actor: {
            authMode: "lab",
            displayName: "Lab operator",
            subjectId: "lab",
            username: "lab"
          },
          alertPreferences: {},
          preferences: {
            trackHistoryLimit: 120,
            trackHistoryWindowSeconds: 180
          },
          updatedAt: "2026-05-19T08:00:00Z"
        });
      }
      if (url.includes("/api/v1/sources/health")) {
        return jsonResponse({ items: [] });
      }
      if (url.includes("/api/v1/sources")) {
        return jsonResponse({
          items: [
            {
              sourceSystemId: "sim-air-situation-001",
              displayName: "COP Air Situation Simulator",
              sourceType: "SIMULATOR",
              status: "ACTIVE",
              synthetic: true
            }
          ]
        });
      }
      if (url.includes("/api/v1/cop/tracks?includeSynthetic=true")) {
        return jsonResponse({ items: [] });
      }
      if (url.includes("/api/v1/cop/track-history?seconds=180&limit=120")) {
        return jsonResponse({ items: [] });
      }
      throw new Error(`Unexpected request ${url}`);
    });

    vi.stubGlobal("fetch", fetchMock);
    render(<App />);

    await waitFor(() =>
      expect(fetchMock).toHaveBeenCalledWith(
        expect.stringContaining("/api/v1/cop/tracks?includeSynthetic=true"),
        expect.any(Object)
      )
    );
    expect(screen.queryByText(/Datový zdroj je připojený/u)).toBeNull();
    expect(screen.queryByText("Čekám na georeferencované situační objekty.")).toBeNull();
  });

  it("clears active background polling when the document becomes hidden", async () => {
    Object.defineProperty(document, "visibilityState", { configurable: true, value: "visible" });
    const clearIntervalSpy = vi.spyOn(window, "clearInterval");
    const fetchMock = createEmptyDashboardFetchMock();
    vi.stubGlobal("fetch", fetchMock);
    render(<App />);

    await waitFor(() =>
      expect(fetchMock).toHaveBeenCalledWith(
        expect.stringContaining("/api/v1/cop/tracks?includeSynthetic=true"),
        expect.any(Object)
      )
    );
    const clearedBeforeHide = clearIntervalSpy.mock.calls.length;

    act(() => {
      Object.defineProperty(document, "visibilityState", { configurable: true, value: "hidden" });
      document.dispatchEvent(new Event("visibilitychange"));
    });

    await waitFor(() => expect(clearIntervalSpy.mock.calls.length).toBeGreaterThan(clearedBeforeHide));
  });

  it("restores the last local snapshot when the COP API is unavailable", async () => {
    installTestLocalStorage();
    writeCopOfflineSnapshot(
      {
        alerts: [],
        health: {
          status: "ok",
          timestamp: "2026-05-19T08:00:00Z"
        },
        objects: [
          {
            affiliation: "HOSTILE",
            confidence: 0.88,
            domain: "AIR",
            objectId: "OFFLINE_TRACK-001",
            objectType: "UAV",
            position: {
              lat: 50.11,
              lon: 14.45
            },
            status: "ACTIVE",
            synthetic: true
          }
        ],
        sourceHealth: [],
        sources: [
          {
            displayName: "Cached SIM source",
            sourceSystemId: "sim-air-situation-001",
            sourceType: "SIMULATOR",
            status: "ACTIVE",
            synthetic: true
          }
        ],
        trackHistory: {}
      },
      "lab",
      "2026-05-19T08:00:00Z"
    );
    vi.stubGlobal(
      "fetch",
      vi.fn(async () => {
        throw new Error("Network down");
      })
    );

    render(<App />);

    await waitFor(() => expect(screen.getAllByText("OFFLINE_TRACK-001").length).toBeGreaterThan(0));
    expect(screen.getByText("Omezený režim s uloženým náhledem")).toBeTruthy();
    expect(screen.getByText(/Uloženo/u)).toBeTruthy();
  });
});

function createEmptyDashboardFetchMock() {
  return vi.fn(async (input: RequestInfo | URL) => {
    const url = String(input);
    if (url.includes("/health/ready")) {
      return jsonResponse({ status: "ok", timestamp: "2026-05-19T08:00:00Z" });
    }
    if (url.includes("/api/v1/me/preferences")) {
      return jsonResponse({
        actor: { authMode: "lab", displayName: "Lab operator", subjectId: "lab", username: "lab" },
        alertPreferences: {},
        preferences: { trackHistoryLimit: 120, trackHistoryWindowSeconds: 180 },
        updatedAt: "2026-05-19T08:00:00Z"
      });
    }
    if (url.includes("/api/v1/sources/health") || url.includes("/api/v1/sources")) {
      return jsonResponse({ items: [] });
    }
    if (url.includes("/api/v1/cop/tracks?includeSynthetic=true")) {
      return jsonResponse({ items: [] });
    }
    if (url.includes("/api/v1/cop/track-history?seconds=180&limit=120")) {
      return jsonResponse({ items: [] });
    }
    throw new Error(`Unexpected request ${url}`);
  });
}

function testMapCatalogResponse(): unknown {
  return {
    catalogVersion: "map-catalog-v1",
    generatedAt: "2026-05-19T08:00:00Z",
    groups: [
      { groupId: "risks", icon: "alert-triangle", label: "Rizika a výstrahy", order: 10 },
      { groupId: "risks.weather", icon: "cloud-sun", label: "Počasí", order: 20, parentGroupId: "risks" },
      { groupId: "infrastructure", icon: "building-2", label: "Infrastruktura", order: 30 },
      { groupId: "flight", icon: "plane", label: "Letecký provoz", order: 50 }
    ],
    layers: [
      {
        audience: "public",
        defaultVisible: true,
        geometryTypes: ["Point"],
        groupId: "flight",
        kind: "track_stream",
        label: "Veřejné lety",
        layerId: "flight.public.tracks",
        maxZoom: 18,
        minZoom: 4,
        query: {
          mode: "stream",
          providerId: "cop.tracks",
          streamId: "cop.live"
        },
        refreshSeconds: 5,
        role: "primary",
        selectable: true,
        styleProfile: "flight-public-track-v1"
      },
      {
        audience: "public",
        defaultVisible: true,
        geometryTypes: ["Point"],
        groupId: "flight",
        kind: "track_stream",
        label: "Simulace",
        layerId: "flight.sim.tracks",
        maxZoom: 18,
        minZoom: 4,
        query: {
          mode: "stream",
          providerId: "cop.tracks",
          streamId: "cop.live"
        },
        refreshSeconds: 5,
        role: "primary",
        selectable: true,
        styleProfile: "sim-air-track-v1"
      },
      {
        audience: "public",
        defaultVisible: true,
        geometryTypes: ["Point"],
        groupId: "risks.weather",
        kind: "vector_features",
        label: "Počasí",
        layerId: "public.weather.current",
        query: {
          maxFeatures: 50,
          mode: "bbox",
          providerId: "sim.situation-data",
          providerLayerIds: ["weather"],
          providerSourceIds: ["open_meteo"],
          streamId: "features"
        },
        refreshSeconds: 600,
        role: "primary",
        selectable: true,
        styleProfile: "weather-current-v1"
      },
      {
        audience: "public",
        defaultVisible: false,
        geometryTypes: ["Point"],
        groupId: "infrastructure",
        kind: "vector_features",
        label: "Bezpečnostní infrastruktura",
        layerId: "reference.infrastructure.emergency",
        query: {
          maxFeatures: 500,
          mode: "bbox",
          providerId: "sim.situation-data",
          providerLayerIds: ["ground"],
          providerSourceIds: ["reference.infrastructure.emergency"],
          streamId: "reference.infrastructure.emergency"
        },
        refreshSeconds: 3600,
        role: "reference",
        selectable: true,
        styleProfile: "reference-emergency-v1"
      }
    ],
    locale: "cs-CZ",
    providers: [
      { label: "SIM situation data", providerId: "sim.situation-data", status: "online" },
      { label: "COP track stream", providerId: "cop.tracks", status: "online" }
    ],
    sources: [],
    warnings: []
  };
}

function jsonResponse(body: unknown): Response {
  return {
    ok: true,
    status: 200,
    statusText: "OK",
    json: async () => body
  } as Response;
}

function emptyMapQueryResponse(layerIds: string[]): unknown {
  return {
    contractVersion: "cop-map-query-v1",
    generatedAt: "2026-05-19T08:00:00Z",
    query: {
      bbox: { east: 19.1, north: 51.2, south: 48.5, west: 12 },
      layerIds,
      limit: 500
    },
    summary: {
      featureCount: 0,
      layerCount: layerIds.length,
      warningCount: 0
    },
    warnings: []
  };
}

function installMatchMedia(matches: boolean): () => void {
  const original = window.matchMedia;
  Object.defineProperty(window, "matchMedia", {
    configurable: true,
    value: vi.fn((query: string) => ({
      addEventListener: vi.fn(),
      addListener: vi.fn(),
      dispatchEvent: vi.fn(),
      matches,
      media: query,
      onchange: null,
      removeEventListener: vi.fn(),
      removeListener: vi.fn()
    }))
  });
  return () => {
    Object.defineProperty(window, "matchMedia", {
      configurable: true,
      value: original
    });
  };
}

function installTestLocalStorage(): void {
  const localStorageData = new Map<string, string>();
  Object.defineProperty(window, "localStorage", {
    configurable: true,
    value: {
      clear: () => localStorageData.clear(),
      getItem: (key: string) => localStorageData.get(key) ?? null,
      removeItem: (key: string) => localStorageData.delete(key),
      setItem: (key: string, value: string) => localStorageData.set(key, value)
    }
  });
}
