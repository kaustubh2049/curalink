import mongoose from "mongoose";
import { NextResponse } from "next/server";
import { z } from "zod";

import { requireApprovedClinician } from "@/server/auth/guards";
import connectDB from "@/server/db/mongodb";
import { AppError, errorResponse, getCorrelationId } from "@/server/errors";
import ResearchConversation from "@/server/models/ResearchConversation";
import ResearchDocument from "@/server/models/ResearchDocument";
import { RagServiceError, ragFetch, ragServiceAppError } from "@/server/rag/client";
import { researchQuestionSchema } from "@/server/rag/validation";
import { readValidatedJson } from "@/server/validation/request";

type Context = { params: Promise<{ conversationId: string }> };
const answerSchema = z.object({
  question: z.string(), answer: z.string().min(1).max(20_000), retrieved_chunks: z.number().int().nonnegative(),
  sources: z.array(z.object({ source_id: z.number().int().positive(), document_id: z.string(), filename: z.string(), page_number: z.number().int().positive() }).strict()).max(10),
}).strict();

export async function POST(request: Request, context: Context) {
  const correlationId = getCorrelationId(request);
  try {
    const clinician = await requireApprovedClinician();
    const input = await readValidatedJson(request, researchQuestionSchema);
    const { conversationId } = await context.params;
    if (!mongoose.Types.ObjectId.isValid(conversationId)) throw new AppError("VALIDATION_ERROR", "Invalid research conversation id.", 400);
    await connectDB();
    const conversation = await ResearchConversation.findOne({ _id: conversationId, clinicianId: clinician._id });
    if (!conversation) throw new AppError("NOT_FOUND", "Research conversation not found.", 404);
    const selectedIds = input.documentIds ?? conversation.selectedDocumentIds;
    const selectedMode = selectedIds.length > 0;
    const documents = selectedMode
      ? await ResearchDocument.find({ _id: { $in: selectedIds }, clinicianId: clinician._id, status: "indexed" }).select("_id ragDocumentId originalName").lean()
      : [];
    if (selectedMode && documents.length !== selectedIds.length) throw new AppError("FORBIDDEN", "One or more selected PDFs are unavailable.", 403);

    const serviceResponse = await ragFetch("/api/v1/research/ask", {
      method: "POST", headers: { "content-type": "application/json" },
      body: JSON.stringify({ question: input.question, owner_id: clinician._id.toString(), document_ids: selectedMode ? documents.map((document) => document.ragDocumentId) : null, top_k: 5 }),
    }, 3 * 60_000);
    const raw: unknown = await serviceResponse.json();
    const parsed = answerSchema.safeParse(raw);
    if (!parsed.success) throw new Error("Research service returned an invalid response.");

    const sourceIds = [...new Set(parsed.data.sources.map((source) => source.document_id))];
    const sourceDocuments = await ResearchDocument.find({ clinicianId: clinician._id, ragDocumentId: { $in: sourceIds }, status: "indexed" }).select("_id ragDocumentId originalName").lean();
    const documentsByRagId = new Map(sourceDocuments.map((document) => [document.ragDocumentId, document]));
    const citations = parsed.data.sources.flatMap((source) => {
      const document = documentsByRagId.get(source.document_id);
      if (!document) return [];
      return [{ sourceId: source.source_id, documentId: document._id.toString(), filename: document.originalName, pageNumber: source.page_number }];
    });

    const now = new Date();
    const userMessage = { role: "user" as const, content: input.question, createdAt: now, citations: [] };
    const assistantMessage = { role: "assistant" as const, content: parsed.data.answer, createdAt: new Date(), citations, retrievedChunks: parsed.data.retrieved_chunks };
    const update: Record<string, unknown> = {
      searchScope: selectedMode ? "selected" : "library",
      selectedDocumentIds: selectedMode ? documents.map((document) => document._id.toString()) : [],
      messages: { $each: [userMessage, assistantMessage] },
    };
    const $set: Record<string, unknown> = { searchScope: update.searchScope, selectedDocumentIds: update.selectedDocumentIds };
    if (!conversation.messages.length && conversation.title === "New research conversation") $set.title = input.question.slice(0, 72);
    const saved = await ResearchConversation.updateOne({ _id: conversation._id, clinicianId: clinician._id }, { $push: { messages: { $each: [userMessage, assistantMessage] } }, $set });
    if (!saved.matchedCount) throw new AppError("NOT_FOUND", "Research conversation was removed.", 404);
    return NextResponse.json({ success: true, correlationId, data: { userMessage, assistantMessage, searchScope: selectedMode ? "selected" : "library", selectedDocumentIds: update.selectedDocumentIds } });
  } catch (error) { return errorResponse(error instanceof RagServiceError ? ragServiceAppError(error) : error, correlationId); }
}
