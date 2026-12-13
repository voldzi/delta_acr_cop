/**
 * A catalog fan-out issues many pre- and post-read observations against the
 * same durable frontier. Queue behind one check, batching only callers that
 * arrived BEFORE the next check starts. Late arrivals can never reuse an
 * earlier snapshot. The owner still verifies generation and subject per call.
 */
export function providerObservation(check: () => Promise<void>) {
  let queued: Promise<void> | undefined;
  let previous = Promise.resolve();
  return (): Promise<void> => {
    if (!queued) {
      queued = previous.then(() => {
        queued = undefined;
        return check();
      });
      // Only the scheduling tail recovers. Each caller sees the exact failure.
      previous = queued.catch(() => undefined);
    }
    return queued;
  };
}
