import mongoose from "mongoose";
import { NextResponse } from "next/server";

import { requireApprovedClinician } from "@/server/auth/guards";
import connectDB from "@/server/db/mongodb";
import { AppError, errorResponse, getCorrelationId } from "@/server/errors";
import ResearchDocument from "@/server/models/ResearchDocument";
import { RagServiceError, ragFetch, ragServiceAppError } from "@/server/rag/client";

type Context = { params: Promise<{ documentId: string }> };

async function ownedDocument(clinicianId: mongoose.Types.ObjectId, id: string) {
  if (!mongoose.Types.ObjectId.isValid(id)) throw new AppError("VALIDATION_ERROR", "Invalid research document id.", 400);
  const item = await ResearchDocument.findOne({ _id: id, clinicianId });
  if (!item) throw new AppError("NOT_FOUND", "Research document not found.", 404);
  return item;
}

export async function GET(request: Request, context: Context) {
  const correlationId = getCorrelationId(request);
  try {
    const clinician = await requireApprovedClinician();
    const { documentId } = await context.params;
    await connectDB();
    const document = await ownedDocument(clinician._id, documentId);
    return NextResponse.json({ success: true, correlationId, data: {
      id: document._id.toString(), documentId: document.ragDocumentId, filename: document.originalName,
      fileSize: document.fileSize, pageCount: document.pageCount, status: document.status,
      chunkCount: document.chunkCount, uploadedAt: document.uploadedAt, indexedAt: document.indexedAt,
    } });
  } catch (error) { return errorResponse(error, correlationId); }
}

export async function DELETE(request: Request, context: Context) {
  const correlationId = getCorrelationId(request);
  try {
    const clinician = await requireApprovedClinician();
    const { documentId } = await context.params;
    await connectDB();
    const item = await ownedDocument(clinician._id, documentId);
    const query = new URLSearchParams({ owner_id: clinician._id.toString() });
    await ragFetch(`/api/v1/documents/${encodeURIComponent(item.ragDocumentId)}?${query}`, { method: "DELETE" }, 30_000);
    await ResearchDocument.deleteOne({ _id: item._id, clinicianId: clinician._id });
    return NextResponse.json({ success: true, correlationId, data: { deleted: true } });
  } catch (error) { return errorResponse(error instanceof RagServiceError ? ragServiceAppError(error) : error, correlationId); }
}

export async function POST(request: Request, context: Context) {
  const correlationId = getCorrelationId(request);
  try {
    const clinician = await requireApprovedClinician();
    const { documentId } = await context.params;
    await connectDB();
    const item = await ownedDocument(clinician._id, documentId);
    if (item.status === "processing" || item.status === "uploading") throw new AppError("CONFLICT", "This PDF is already being processed.", 409);
    const started = await ResearchDocument.updateOne({ _id: item._id, clinicianId: clinician._id, status: { $in: ["indexed", "failed"] } }, { $set: { status: "processing" }, $unset: { processingError: 1 } });
    if (!started.modifiedCount) throw new AppError("CONFLICT", "This PDF could not be queued for reindexing.", 409);
    try {
      const query = new URLSearchParams({ owner_id: clinician._id.toString(), filename: item.originalName });
      const response = await ragFetch(`/api/v1/documents/${encodeURIComponent(item.ragDocumentId)}/reindex?${query}`, { method: "POST" }, 5 * 60_000);
      const result = await response.json() as { page_count: number; chunk_count: number; embedding_model: string };
      await ResearchDocument.updateOne({ _id: item._id, clinicianId: clinician._id }, { $set: { status: "indexed", pageCount: result.page_count, chunkCount: result.chunk_count, embeddingModel: result.embedding_model, indexedAt: new Date() } });
    } catch (error) {
      await ResearchDocument.updateOne({ _id: item._id, clinicianId: clinician._id }, { $set: { status: "failed", processingError: "PDF reindexing failed. Check RAG service and Ollama availability." } });
      throw ragServiceAppError(error);
    }
    return NextResponse.json({ success: true, correlationId, data: { status: "indexed" } });
  } catch (error) { return errorResponse(error, correlationId); }
}
