import { NextResponse } from "next/server";

import connectDB from "@/server/db/mongodb";
import { requireRole } from "@/server/auth/guards";
import VoiceAssistantSession from "@/server/models/VoiceAssistantSession";
import { AppError, errorResponse, getCorrelationId } from "@/server/errors";
import { getVapiEnvironment } from "@/server/validation/env";
import { createVoiceSession } from "@/server/vapi/session-token";

function assertSameOrigin(request: Request) {
  const origin = request.headers.get("origin");
  if (origin && origin !== new URL(request.url).origin) {
    throw new AppError("FORBIDDEN", "Voice session request origin is not allowed.", 403);
  }
}

export async function GET(request: Request) {
  const correlationId = getCorrelationId(request);
  try {
    await requireRole(["patient"]);
    let enabled = false;
    try {
      const config = getVapiEnvironment();
      enabled = config.VAPI_DATA_PROCESSING_APPROVED === "true";
    } catch {
      enabled = false;
    }
    return NextResponse.json({ success: true, correlationId, data: { enabled } }, { headers: { "Cache-Control": "no-store" } });
  } catch (error) {
    return errorResponse(error, correlationId);
  }
}

export async function POST(request: Request) {
  const correlationId = getCorrelationId(request);
  try {
    assertSameOrigin(request);
    const patient = await requireRole(["patient"]);
    let config: ReturnType<typeof getVapiEnvironment>;
    try { config = getVapiEnvironment(); } catch {
      throw new AppError("DEPENDENCY_UNAVAILABLE", "The voice assistant is not configured yet.", 503);
    }
    if (config.VAPI_DATA_PROCESSING_APPROVED !== "true") {
      throw new AppError("FORBIDDEN", "The voice assistant is unavailable until its privacy configuration is reviewed.", 403);
    }
    await connectDB();
    const voiceSession = createVoiceSession();
    await VoiceAssistantSession.create({ sessionId: voiceSession.sessionId, patientId: patient._id, assistantId: config.NEXT_PUBLIC_VAPI_ASSISTANT_ID, expiresAt: voiceSession.expiresAt });
    return NextResponse.json({
      success: true,
      correlationId,
      data: { sessionId: voiceSession.sessionId, expiresAt: voiceSession.expiresAt.toISOString() },
    }, { headers: { "Cache-Control": "no-store", "Pragma": "no-cache" } });
  } catch (error) {
    return errorResponse(error, correlationId);
  }
}

export async function DELETE(request: Request) {
  const correlationId = getCorrelationId(request);
  try {
    assertSameOrigin(request);
    const patient = await requireRole(["patient"]);
    const payload = await request.json().catch(() => null) as { sessionId?: unknown } | null;
    if (typeof payload?.sessionId !== "string" || !/^[a-f0-9-]{36}$/i.test(payload.sessionId)) throw new AppError("VALIDATION_ERROR", "Voice session is not valid.", 422);
    await connectDB();
    await VoiceAssistantSession.updateOne(
      { sessionId: payload.sessionId, patientId: patient._id, revokedAt: { $exists: false } },
      { $set: { revokedAt: new Date() } },
    );
    return NextResponse.json({ success: true, correlationId, data: { revoked: true } }, { headers: { "Cache-Control": "no-store" } });
  } catch (error) {
    return errorResponse(error, correlationId);
  }
}
