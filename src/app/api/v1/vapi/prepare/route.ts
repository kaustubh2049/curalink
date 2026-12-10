import { NextResponse } from "next/server";
import { z } from "zod";

import { requireRole } from "@/server/auth/guards";
import { AppError, errorResponse, getCorrelationId } from "@/server/errors";
import connectDB from "@/server/db/mongodb";
import { executePatientVoiceTool } from "@/server/vapi/patient-tools";
import { getVapiEnvironment } from "@/server/validation/env";

const requestSchema = z.object({
  toolName: z.enum(["start_assessment", "prepare_appointment_booking", "prepare_appointment_action"]),
  arguments: z.unknown(),
}).strict();

export async function POST(request: Request) {
  const correlationId = getCorrelationId(request);
  try {
    if (request.headers.get("origin") !== new URL(request.url).origin) {
      throw new AppError("FORBIDDEN", "Voice preparation requests must come from the CuraLink page.", 403);
    }
    const config = getVapiEnvironment();
    if (config.VAPI_DATA_PROCESSING_APPROVED !== "true") {
      throw new AppError("FORBIDDEN", "Voice support is unavailable until its privacy configuration is reviewed.", 403);
    }
    const text = await request.text();
    if (text.length > 12_000) throw new AppError("VALIDATION_ERROR", "Voice request is too large.", 413);
    let raw: unknown;
    try { raw = JSON.parse(text); } catch { throw new AppError("VALIDATION_ERROR", "Invalid voice request.", 400); }
    const input = requestSchema.parse(raw);
    const patient = await requireRole(["patient"]);
    await connectDB();
    const result = await executePatientVoiceTool(input.toolName, input.arguments, { patient });
    return NextResponse.json({ success: true, correlationId, data: result }, { headers: { "Cache-Control": "no-store" } });
  } catch (error) {
    return errorResponse(error, correlationId);
  }
}
