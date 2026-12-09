import { NextResponse } from "next/server";
import { requireApprovedClinician } from "@/server/auth/guards";
import { errorResponse, getCorrelationId } from "@/server/errors";
import { RagServiceError, ragFetch, ragServiceAppError } from "@/server/rag/client";

export async function GET(request: Request) {
  const correlationId = getCorrelationId(request);
  try {
    await requireApprovedClinician();
    const response = await ragFetch("/api/v1/health", {}, 5_000);
    return NextResponse.json({ success: true, correlationId, data: await response.json() });
  } catch (error) { return errorResponse(error instanceof RagServiceError ? ragServiceAppError(error) : error, correlationId); }
}
