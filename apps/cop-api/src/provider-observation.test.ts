import { expect, it, vi } from "vitest";
import { providerObservation } from "./provider-observation.js";

it("batches a burst before sampling, never reuses a sample after the read starts", async () => {
  let finish!: () => void;
  const first = new Promise<void>(resolve => { finish = resolve; });
  const read = vi.fn(async () => {}).mockReturnValueOnce(first).mockRejectedValueOnce(new Error("advanced"));
  const observe = providerObservation(read);
  const initial = Promise.all(Array.from({ length: 60 }, observe));
  await Promise.resolve();
  expect(read).toHaveBeenCalledOnce();
  const next = Array.from({ length: 30 }, observe);
  finish();
  await initial;
  expect((await Promise.allSettled(next)).every(r => r.status === "rejected")).toBe(true);
  expect(read).toHaveBeenCalledTimes(2);
  await observe();
  expect(read).toHaveBeenCalledTimes(3);
});
