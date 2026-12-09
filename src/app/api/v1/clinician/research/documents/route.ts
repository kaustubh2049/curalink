import { randomUUID } from "node:crypto";
import { NextResponse } from "next/server";
import { z } from "zod";

import { requireApprovedClinician } from "@/server/auth/guards";
import connectDB from "@/server/db/mongodb";
import { AppError, errorResponse, getCorrelationId } from "@/server/errors";
import ResearchDocument from "@/server/models/ResearchDocument";
import { RagServiceError, ragFetch } from "@/server/rag/client";

const MAX_PDF_BYTES = 25 * 1024 * 1024;
const MAX_FILES_PER_UPLOAD = 5;
const indexedResponseSchema = z.object({
  document_id: z.string().uuid(), page_count: z.number().int().positive(), chunk_count: z.number().int().nonnegative(),
  stored_chunks: z.number().int().nonnegative(), status: z.literal("indexed"), embedding_model: z.string(), filename: z.string(), file_size: z.number(),
});

export async function GET(request: Request) {
  const correlationId = getCorrelationId(request);
  try {
    const clinician = await requireApprovedClinician();
    await connectDB();
    const q = new URL(request.url).searchParams.get("q")?.trim().slice(0, 100) ?? "";
    const filter = { clinicianId: clinician._id, ...(q ? { originalName: { $regex: q.replace(/[.*+?^${}()|[\]\\]/g, "\\$&"), $options: "i" } } : {}) };
    const documents = await ResearchDocument.find(filter).select("ragDocumentId originalName fileSize pageCount mimeType status chunkCount embeddingModel uploadedAt indexedAt processingError")
      .sort({ uploadedAt: -1 }).limit(200).lean();
    return NextResponse.json({ success: true, correlationId, data: documents.map((document) => ({
      id: document._id.toString(), documentId: document.ragDocumentId, filename: document.originalName,
      fileSize: document.fileSize, pageCount: document.pageCount, mimeType: document.mimeType,
      status: document.status, chunkCount: document.chunkCount, embeddingModel: document.embeddingModel,
      uploadedAt: document.uploadedAt, indexedAt: document.indexedAt, processingError: document.processingError,
    })) });
  } catch (error) { return errorResponse(error, correlationId); }
}

export async function POST(request: Request) {
  const correlationId = getCorrelationId(request);
  try {
    const clinician = await requireApprovedClinician();
    await connectDB();
    let data: FormData;
    try { data = await request.formData(); } catch { throw new AppError("VALIDATION_ERROR", "Select one or more PDF files to upload.", 400); }
    const files = [...data.getAll("files"), ...data.getAll("file")].filter((value): value is File => value instanceof File);
    if (!files.length || files.length > MAX_FILES_PER_UPLOAD) throw new AppError("VALIDATION_ERROR", "Upload between 1 and 5 PDFs at a time.", 422);
    const results = [];
    for (const file of files) {
      const documentId = randomUUID();
      const record = await ResearchDocument.create({
        clinicianId: clinician._id, ragDocumentId: documentId, originalName: file.name.slice(0, 255),
        storageReference: `rag-service:${documentId}`, fileSize: file.size, pageCount: 0, mimeType: "application/pdf",
        status: "uploading", chunkCount: 0, embeddingModel: "qwen3-embedding:0.6b", uploadedAt: new Date(),
      });
      try {
        if (file.type !== "application/pdf" || file.size < 5 || file.size > MAX_PDF_BYTES) {
          throw new AppError("VALIDATION_ERROR", "PDF files must be valid, non-empty, and no larger than 25 MB.", 422);
        }
        const bytes = new Uint8Array(await file.arrayBuffer());
        if (new TextDecoder().decode(bytes.subarray(0, 5)) !== "%PDF-") throw new AppError("VALIDATION_ERROR", "The selected file does not have a valid PDF signature.", 422);
        await ResearchDocument.updateOne({ _id: record._id, clinicianId: clinician._id }, { $set: { status: "processing" } });
        const body = new FormData();
        body.set("owner_id", clinician._id.toString());
        body.set("document_id", documentId);
        body.set("file", new Blob([bytes], { type: "application/pdf" }), file.name.slice(0, 255));
        const response = await ragFetch("/api/v1/documents/upload", { method: "POST", body }, 5 * 60_000);
        const raw: unknown = await response.json();
        const parsed = indexedResponseSchema.safeParse(raw);
        if (!parsed.success || parsed.data.document_id !== documentId) throw new Error("Invalid indexing response.");
        await ResearchDocument.updateOne({ _id: record._id, clinicianId: clinician._id }, { $set: {
          status: "indexed", pageCount: parsed.data.page_count, chunkCount: parsed.data.chunk_count,
          embeddingModel: parsed.data.embedding_model, indexedAt: new Date(),
        }, $unset: { processingError: 1 } });
        results.push({ id: record._id.toString(), documentId, filename: file.name, status: "indexed", pageCount: parsed.data.page_count, chunkCount: parsed.data.chunk_count, uploadedAt: record.uploadedAt });
      } catch (error) {
        const safeError = error instanceof RagServiceError && error.status === 413
          ? "PDF is too large or has too many pages."
          : error instanceof AppError ? error.message
            : "PDF indexing failed. Check that Ollama and the RAG service are running.";
        await ResearchDocument.updateOne({ _id: record._id, clinicianId: clinician._id }, { $set: { status: "failed", processingError: safeError.slice(0, 300) } });
        results.push({ id: record._id.toString(), documentId, filename: file.name, status: "failed", processingError: safeError });
      }
    }
    return NextResponse.json({ success: true, correlationId, data: results }, { status: 201 });
  } catch (error) { return errorResponse(error, correlationId); }
}
