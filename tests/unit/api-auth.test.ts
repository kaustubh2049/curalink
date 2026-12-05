import { afterEach, describe, expect, it, vi } from "vitest";

import { getCurrentUser, SESSION_EXPIRED_EVENT } from "@/lib/api";

afterEach(() => {
  vi.unstubAllGlobals();
});

describe("API session expiry handling", () => {
  it("signals the shared session provider when an API request returns 401", async () => {
    const dispatchEvent = vi.fn();
    vi.stubGlobal("window", { dispatchEvent });
    vi.stubGlobal(
      "fetch",
      vi.fn().mockResolvedValue(
        new Response(
          JSON.stringify({
            success: false,
            message: "Authentication required.",
            code: "UNAUTHENTICATED",
          }),
          {
            status: 401,
            headers: { "Content-Type": "application/json" },
          },
        ),
      ),
    );

    await expect(getCurrentUser()).rejects.toMatchObject({ status: 401 });

    expect(dispatchEvent).toHaveBeenCalledOnce();
    expect(dispatchEvent.mock.calls[0][0]).toMatchObject({
      type: SESSION_EXPIRED_EVENT,
    });
  });
});
