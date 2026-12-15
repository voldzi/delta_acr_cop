// @vitest-environment jsdom
import { beforeEach, expect, it, vi } from "vitest";
import { readStoredRoomTimeline, removeStoredRoomTimelineMessage } from "./timeline-cache";

const storage = new Map<string, string>();
const room = "!shared:example.test";
const key = (owner: string) => `cop.chat.timelineCache.v1.${encodeURIComponent(owner)}.${encodeURIComponent(room)}`;
const message = (id: string, body: string) =>
  ({ eventId: id, body, kind: "text", own: false, sender: "fixture", timestamp: "2026-01-01T00:00:00Z" });

beforeEach(() => {
  storage.clear();
  Object.defineProperty(window, "localStorage", {
    configurable: true,
    value: {
      getItem: (name: string) => storage.get(name) ?? null,
      setItem: (name: string, value: string) => storage.set(name, value),
      removeItem: (name: string) => storage.delete(name)
    }
  });
  vi.stubGlobal("indexedDB", undefined);
});

it("loads legacy history only for the requested owner and never creates another copy", async () => {
  storage.set(key("owner-a"), JSON.stringify([message("$a", "Message A")]));
  storage.set(key("owner-b"), JSON.stringify([message("$b", "Message B")]));
  expect((await readStoredRoomTimeline("owner-a", room)).map((item) => item.body)).toEqual(["Message A"]);
  expect((await readStoredRoomTimeline("owner-b", room)).map((item) => item.body)).toEqual(["Message B"]);
  expect(await readStoredRoomTimeline("other-owner", room)).toEqual([]);
  expect(storage.size).toBe(2);
});

it("removes one redacted legacy message without erasing the other owner's history", async () => {
  storage.set(key("owner-a"), JSON.stringify([message("$a", "Removed"), message("$kept", "Kept")]));
  const otherHistory = JSON.stringify([message("$a", "Other history")]);
  storage.set(key("owner-b"), otherHistory);
  await removeStoredRoomTimelineMessage("owner-a", room, "$a");
  expect((await readStoredRoomTimeline("owner-a", room)).map((item) => item.eventId)).toEqual(["$kept"]);
  expect(storage.get(key("owner-b"))).toBe(otherHistory);
});
