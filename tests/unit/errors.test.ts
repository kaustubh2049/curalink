import { describe, expect, it } from "vitest";
import { AppError, errorResponse } from "@/server/errors";

describe("standard API errors", () => {
  it("maps application errors to status and correlation IDs", async () => {
    const response = errorResponse(
      new AppError("UNAUTHENTICATED", "Authentication required.", 401),
      "test-correlation",
    );
    expect(response.status).toBe(401);
    expect(await response.json()).toMatchObject({
      success: false,
      code: "UNAUTHENTICATED",
      correlationId: "test-correlation",
    });
  });

  it("does not expose unexpected error details", async () => {
    const response = errorResponse(
      new Error("mongodb://secret-user:secret-password@cluster"),
      "test-correlation",
    );
    expect(response.status).toBe(500);
    expect(await response.json()).not.toHaveProperty("stack");
  });
});
