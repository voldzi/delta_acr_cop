// @vitest-environment jsdom
import React from "react";
import { fireEvent, render, screen } from "@testing-library/react";
import { afterEach, describe, expect, it, vi } from "vitest";
import type { CreateSketchDrawingRequest } from "./CopMap";
import { floodExerciseIncidentSources, floodExerciseLine, floodUnderpass } from "./flood-exercise";
import { PublicFloodDemo } from "./PublicFloodDemo";

const observe = vi.hoisted(() => vi.fn());
vi.mock("./public-analytics", () => ({ observePublicDemoPageview: observe }));
vi.mock("./CopMap", () => ({
  CopMap: ({ onCreateSketchDrawing }: { onCreateSketchDrawing?: (input: CreateSketchDrawingRequest) => boolean }) =>
    onCreateSketchDrawing ? (
      <button
        onClick={() =>
          onCreateSketchDrawing({
            kind: "line",
            geometry: { type: "LineString", coordinates: [[...floodUnderpass], [14.398, 50.1586]] }
          })
        }
      >
        Potvrdit zákres v mapě
      </button>
    ) : null
}));

const click = (name: string) => fireEvent.click(screen.getByRole("button", { name }));
afterEach(() => {
  vi.clearAllMocks();
  sessionStorage.clear();
});

describe("povodňový nácvik operátora", () => {
  it("propojí pouze dvě související hlášení a přijímá zákres jen z cvičné oblasti", () => {
    expect(floodExerciseIncidentSources().map(({ id }) => id)).toEqual(["underpass-a", "underpass-b"]);
    expect(floodExerciseLine([[0, 0], [...floodUnderpass]])).toBeNull();
    expect(floodExerciseLine([[14.4, Infinity], [...floodUnderpass]])).toBeNull();
    expect(floodExerciseLine([[14.398, 50.159], [...floodUnderpass]])).toHaveLength(2);
  });

  it("udrží úkol při návratu a projde cvičením bez analytiky a bez požadavků na API", () => {
    const fetch = vi.spyOn(globalThis, "fetch").mockRejectedValue(new Error("Cvičení nemá volat API"));
    const view = render(<PublicFloodDemo exercise />);
    try {
      click("Spustit scénář");
      expect((screen.getByRole("button", { name: "Další krok" }) as HTMLButtonElement).disabled).toBe(true);
      click("Převzít cvičný incident");
      click("Další krok");
      fireEvent.change(screen.getByLabelText("Úkol k podjezdu"), { target: { value: "Ověřit vodu u vjezdu" } });
      click("Zpět");
      click("Další krok");
      expect((screen.getByLabelText("Úkol k podjezdu") as HTMLInputElement).value).toBe("Ověřit vodu u vjezdu");
      click("Uložit cvičný úkol");
      click("Potvrdit zákres v mapě");
      click("Další krok");
      click("Připravit modelové sdělení");
      click("Další krok");
      expect(screen.getByText("Poslední modelové ověření 14:32. Současný stav není znám.")).toBeTruthy();
      expect(observe).not.toHaveBeenCalled();
      expect(fetch).not.toHaveBeenCalled();
      view.unmount();
      const restored = render(<PublicFloodDemo exercise />);
      expect(screen.getByText("Poslední modelové ověření 14:32. Současný stav není znám.")).toBeTruthy();
      click("Ukončit cvičení a vyčistit tuto kartu");
      click("Spustit scénář");
      expect((screen.getByRole("button", { name: "Další krok" }) as HTMLButtonElement).disabled).toBe(true);
      restored.unmount();
    } finally {
      fetch.mockRestore();
      view.unmount();
    }
  });

  it("zachovává veřejný průchod bez nástrojů zápisu", () => {
    const view = render(<PublicFloodDemo />);
    try {
      click("Spustit scénář");
      click("Další krok");
      expect(screen.getByText("Modelově schválené sdělení")).toBeTruthy();
      expect(screen.queryByRole("button", { name: "Převzít cvičný incident" })).toBeNull();
      expect(observe).toHaveBeenCalledTimes(1);
    } finally {
      view.unmount();
    }
  });
});
