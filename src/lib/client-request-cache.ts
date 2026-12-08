export interface JsonRequestResult<T = unknown> {
  ok: boolean;
  status: number;
  body: T;
}

const pendingGetRequests = new Map<string, Promise<JsonRequestResult>>();

/**
 * Reuses an in-flight GET during concurrent React effects (including the
 * development Strict Mode remount). Responses are not retained after the
 * request completes, so mutations and later navigations always fetch fresh
 * data.
 */
export async function requestJson<T = unknown>(
  url: string,
  init: RequestInit = {},
): Promise<JsonRequestResult<T>> {
  const method = (init.method ?? "GET").toUpperCase();
  // A caller that can abort its request must not share that request with a
  // different component whose lifetime may be longer.
  const deduplicate = method === "GET" && !init.signal;
  const key = `${method}:${url}`;
  if (deduplicate) {
    const existing = pendingGetRequests.get(key);
    if (existing) return existing as Promise<JsonRequestResult<T>>;
  }

  const request = fetch(url, { ...init, method, cache: "no-store" }).then(
    async (response): Promise<JsonRequestResult> => ({
      ok: response.ok,
      status: response.status,
      body: await response.json(),
    }),
  );

  if (!deduplicate) return request as Promise<JsonRequestResult<T>>;
  pendingGetRequests.set(key, request);
  try {
    return await request as JsonRequestResult<T>;
  } finally {
    if (pendingGetRequests.get(key) === request) pendingGetRequests.delete(key);
  }
}
