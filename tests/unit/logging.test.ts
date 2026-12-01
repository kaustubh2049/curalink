import { describe, expect, it } from "vitest";
import { redactSensitiveData } from "@/server/logging";

describe("safe logging", () => {
  it("redacts sensitive keys recursively", () => {
    const result = redactSensitiveData({
      user: "u1",
      authorization: "Bearer secret",
      nested: { providerSecret: "value", status: "ok" },
    });
    expect(result).toEqual({
      user: "u1",
      authorization: "[redacted]",
      nested: { providerSecret: "[redacted]", status: "ok" },
    });
  });
});
