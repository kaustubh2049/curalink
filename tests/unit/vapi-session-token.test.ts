import { afterEach, describe, expect, it } from "vitest";
import { createVoiceSession, verifyVapiWebhookSecret } from "@/server/vapi/session-token";

const keys = ["NEXT_PUBLIC_VAPI_PUBLIC_KEY", "NEXT_PUBLIC_VAPI_ASSISTANT_ID", "VAPI_TOOL_WEBHOOK_SECRET", "VAPI_DATA_PROCESSING_APPROVED"] as const;
const previous = new Map<string, string | undefined>();

function configure() {
  for (const key of keys) previous.set(key, process.env[key]);
  process.env.NEXT_PUBLIC_VAPI_PUBLIC_KEY = "public-test-key";
  process.env.NEXT_PUBLIC_VAPI_ASSISTANT_ID = "assistant-test-id";
  process.env.VAPI_TOOL_WEBHOOK_SECRET = "synthetic-test-webhook-secret-value-123456";
  process.env.VAPI_DATA_PROCESSING_APPROVED = "false";
}

describe("Vapi session credentials", () => {
  afterEach(() => {
    for (const [key, value] of previous) {
      if (value === undefined) delete process.env[key];
      else process.env[key] = value;
    }
    previous.clear();
  });

  it("creates an opaque short-lived session identifier", () => {
    configure();
    const session = createVoiceSession();
    expect(session.sessionId).toMatch(/^[a-f0-9-]{36}$/i);
    expect(session.expiresAt.getTime()).toBeGreaterThan(Date.now());
    expect(session.expiresAt.getTime() - Date.now()).toBeLessThanOrEqual(20 * 60 * 1000);
  });

  it("compares webhook credentials without accepting wrong values", () => {
    configure();
    expect(verifyVapiWebhookSecret("synthetic-test-webhook-secret-value-123456")).toBe(true);
    expect(verifyVapiWebhookSecret("incorrect-secret-value-123456789012345678")).toBe(false);
  });
});
