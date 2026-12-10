import { NextResponse } from "next/server";
import { z } from "zod";

import connectDB from "@/server/db/mongodb";
import User from "@/server/models/User";
import VoiceAssistantSession from "@/server/models/VoiceAssistantSession";
import { getVapiEnvironment } from "@/server/validation/env";
import { verifyVapiWebhookSecret } from "@/server/vapi/session-token";
import { executePatientVoiceTool, voiceToolNames } from "@/server/vapi/patient-tools";

const incomingCallSchema = z.object({
  id: z.string().min(1).max(160),
  type: z.literal("function"),
  function: z.object({ name: z.string().min(1).max(100), arguments: z.unknown() }).passthrough(),
}).passthrough();

const bodySchema = z.object({
  message: z.object({
    type: z.literal("tool-calls"),
    toolCallList: z.array(incomingCallSchema).min(1).max(5),
    call: z.object({ assistantId: z.string().optional(), assistant: z.object({ id: z.string().optional() }).passthrough().optional() }).passthrough().optional(),
  }).passthrough(),
}).passthrough();

function unauthorized() {
  return NextResponse.json({ success: false, message: "Voice tool authentication failed." }, { status: 401, headers: { "Cache-Control": "no-store" } });
}

function safeToolError(error: unknown) {
  if (error instanceof z.ZodError) return "Some information is missing or invalid. Ask the patient to clarify it and try again.";
  if (error instanceof Error && error.message === "Unsupported CuraLink voice tool.") return "That CuraLink action is not available.";
  return "CuraLink could not complete that request right now. Please try again or open the relevant page.";
}

export async function POST(request: Request) {
  const authHeader = request.headers.get("authorization");
  const webhookCredential = authHeader?.startsWith("Bearer ") ? authHeader.slice(7) : "";
  if (!verifyVapiWebhookSecret(webhookCredential)) return unauthorized();

  let config: ReturnType<typeof getVapiEnvironment>;
  try { config = getVapiEnvironment(); } catch { return unauthorized(); }
  if (config.VAPI_DATA_PROCESSING_APPROVED !== "true") return unauthorized();

  let rawBody: unknown;
  try {
    const text = await request.text();
    if (text.length > 32_000) return NextResponse.json({ success: false, message: "Voice tool request is too large." }, { status: 413 });
    rawBody = JSON.parse(text);
  } catch {
    return NextResponse.json({ success: false, message: "Invalid voice tool request." }, { status: 400 });
  }
  const body = bodySchema.safeParse(rawBody);
  if (!body.success) return NextResponse.json({ success: false, message: "Invalid voice tool request." }, { status: 400 });
  const sessionIds = body.data.message.toolCallList.map((toolCall) => {
    const args = toolCall.function.arguments && typeof toolCall.function.arguments === "object" && !Array.isArray(toolCall.function.arguments)
      ? toolCall.function.arguments as Record<string, unknown>
      : {};
    return args.voiceSessionId;
  });
  if (sessionIds.some((id) => typeof id !== "string" || !/^[a-f0-9-]{36}$/i.test(id)) || new Set(sessionIds).size !== 1) return unauthorized();
  const sessionId = sessionIds[0] as string;
  const requestAssistantId = body.data.message.call?.assistantId ?? body.data.message.call?.assistant?.id;

  try {
    await connectDB();
    const voiceSession = await VoiceAssistantSession.findOne({
      sessionId,
      ...(requestAssistantId ? { assistantId: requestAssistantId } : {}),
      expiresAt: { $gt: new Date() },
      revokedAt: { $exists: false },
    }).select("sessionId patientId assistantId").lean();
    if (!voiceSession) return unauthorized();
    const patient = await User.findOne({ _id: voiceSession.patientId, role: "patient", status: "active", onboardingStatus: "complete" })
      .select("_id name role status aiProcessingConsentVersion aiProcessingConsentAcceptedAt aiProcessingConsentRevokedAt");
    if (!voiceSession || !patient || (requestAssistantId && voiceSession.assistantId !== requestAssistantId)) return unauthorized();

    const results = await Promise.all(body.data.message.toolCallList.map(async (toolCall) => {
      if (!(voiceToolNames as readonly string[]).includes(toolCall.function.name)) {
        return { toolCallId: toolCall.id, error: "That CuraLink action is not available." };
      }
      try {
        const rawArgs = toolCall.function.arguments && typeof toolCall.function.arguments === "object" && !Array.isArray(toolCall.function.arguments)
          ? { ...(toolCall.function.arguments as Record<string, unknown>) }
          : toolCall.function.arguments;
        if (rawArgs && typeof rawArgs === "object" && !Array.isArray(rawArgs)) delete (rawArgs as Record<string, unknown>).voiceSessionId;
        const result = await executePatientVoiceTool(toolCall.function.name, rawArgs, { patient });
        return { toolCallId: toolCall.id, result: JSON.stringify(result) };
      } catch (error) {
        return { toolCallId: toolCall.id, error: safeToolError(error) };
      }
    }));

    // Vapi's Function tool protocol requires HTTP 200 and a flat result/error string per tool call.
    return NextResponse.json({ results }, { headers: { "Cache-Control": "no-store" } });
  } catch {
    return NextResponse.json({
      results: body.data.message.toolCallList.map((toolCall) => ({ toolCallId: toolCall.id, error: "CuraLink could not complete that request right now. Please try again." })),
    }, { headers: { "Cache-Control": "no-store" } });
  }
}
