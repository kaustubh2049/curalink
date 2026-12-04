import { describe, expect, it } from "vitest";

import { isRetryableGroqError } from "@/server/ai/groq";

describe("Groq retry classification", () => {
  it.each([408, 429, 500, 502, 503, 504])(
    "retries transient HTTP status %i",
    (status) => {
      const error = Object.assign(new Error("Groq error"), { status });
      expect(isRetryableGroqError(error)).toBe(true);
    },
  );

  it.each([400, 401, 403, 404])(
    "does not retry permanent HTTP status %i",
    (status) => {
      const error = Object.assign(new Error("Groq error"), { status });
      expect(isRetryableGroqError(error)).toBe(false);
    },
  );

  it("does not retry errors without a transient HTTP status", () => {
    expect(isRetryableGroqError(new Error("network failure"))).toBe(false);
  });
});
