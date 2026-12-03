const tripWriteTails = new Map<string, Promise<void>>();

export const isItineraryTripWriteInProgress = (tripId: string): boolean =>
  Boolean(tripId && tripWriteTails.has(tripId));

export const tryRunWithItineraryTripWriteCoordinator = async <T>(
  tripId: string,
  operation: () => Promise<T> | T,
): Promise<{ acquired: true; result: T } | { acquired: false }> => {
  if (!tripId) return { acquired: true, result: await operation() };
  if (tripWriteTails.has(tripId)) return { acquired: false };

  let release!: () => void;
  const tail = new Promise<void>((resolve) => { release = resolve; });
  tripWriteTails.set(tripId, tail);
  try {
    return { acquired: true, result: await operation() };
  } finally {
    release();
    if (tripWriteTails.get(tripId) === tail) tripWriteTails.delete(tripId);
  }
};

/**
 * Serialize itinerary-affecting writes for one Trip within this browser session.
 * Different Trips remain independent. A rejected write never poisons the queue.
 */
export const runWithItineraryTripWriteCoordinator = async <T>(
  tripId: string,
  operation: () => Promise<T> | T,
): Promise<T> => {
  if (!tripId) return operation();

  const previous = tripWriteTails.get(tripId) ?? Promise.resolve();
  let release!: () => void;
  const turn = new Promise<void>((resolve) => { release = resolve; });
  const tail = previous.catch(() => undefined).then(() => turn);
  tripWriteTails.set(tripId, tail);

  await previous.catch(() => undefined);
  try {
    return await operation();
  } finally {
    release();
    if (tripWriteTails.get(tripId) === tail) tripWriteTails.delete(tripId);
  }
};
