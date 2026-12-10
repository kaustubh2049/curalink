import { randomUUID, timingSafeEqual } from "node:crypto";

import { getVapiEnvironment } from "@/server/validation/env";

const VOICE_SESSION_TTL_MS = 20 * 60 * 1000;
export function createVoiceSession() {
  getVapiEnvironment();
  const sessionId = randomUUID();
  return { sessionId, expiresAt: new Date(Date.now() + VOICE_SESSION_TTL_MS) };
}

export function verifyVapiWebhookSecret(suppliedValue: string): boolean {
  let expectedValue: string;
  try { expectedValue = getVapiEnvironment().VAPI_TOOL_WEBHOOK_SECRET; } catch { return false; }
  const expected = Buffer.from(expectedValue);
  const supplied = Buffer.from(suppliedValue);
  return supplied.length === expected.length && timingSafeEqual(supplied, expected);
}
