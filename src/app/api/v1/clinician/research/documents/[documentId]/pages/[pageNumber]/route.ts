import mongoose from "mongoose";
import { NextResponse } from "next/server";

import { requireApprovedClinician } from "@/server/auth/guards";
import connectDB from "@/server/db/mongodb";
import { AppError, errorResponse, getCorrelationId } from "@/server/errors";
import ResearchDocument from "@/server/models/ResearchDocument";
import { RagServiceError, ragFetch, ragServiceAppError } from "@/server/rag/client";

type Context = { params: Promise<{ documentId: string; pageNumber: string }> };
export async function GET(request: Request, context: Context) {
  const correlationId = getCorrelationId(request);
  try {
    const clinician = await requireApprovedClinician();
    const { documentId, pageNumber: rawPage } = await context.params;
    if (!mongoose.Types.ObjectId.isValid(documentId)) throw new AppError("VALIDATION_ERROR", "Invalid research document id.", 400);
    const pageNumber = Number(rawPage);
    if (!Number.isSafeInteger(pageNumber) || pageNumber < 1) throw new AppError("VALIDATION_ERROR", "Invalid PDF page number.", 400);
    await connectDB();
    const document = await ResearchDocument.findOne({ _id: documentId, clinicianId: clinician._id, status: "indexed" }).select("ragDocumentId pageCount").lean();
    if (!document) throw new AppError("NOT_FOUND", "Research document not found.", 404);
    if (pageNumber > document.pageCount) throw new AppError("NOT_FOUND", "PDF page not found.", 404);
    const query = new URLSearchParams({ owner_id: clinician._id.toString() });
    const response = await ragFetch(`/api/v1/documents/${encodeURIComponent(document.ragDocumentId)}/pages/${pageNumber}?${query}`, {}, 30_000);
    const bytes = await response.arrayBuffer();
    return new NextResponse(bytes, { headers: { "content-type": "image/png", "cache-control": "private, no-store" } });
  } catch (error) { return errorResponse(error instanceof RagServiceError ? ragServiceAppError(error) : error, correlationId); }
}
