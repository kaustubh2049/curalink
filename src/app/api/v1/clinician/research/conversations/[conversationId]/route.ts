import mongoose from "mongoose";
import { NextResponse } from "next/server";

import { requireApprovedClinician } from "@/server/auth/guards";
import connectDB from "@/server/db/mongodb";
import { AppError, errorResponse, getCorrelationId } from "@/server/errors";
import ResearchConversation from "@/server/models/ResearchConversation";
import ResearchDocument from "@/server/models/ResearchDocument";
import { conversationUpdateSchema } from "@/server/rag/validation";
import { readValidatedJson } from "@/server/validation/request";

type Context = { params: Promise<{ conversationId: string }> };
async function findOwned(clinicianId: mongoose.Types.ObjectId, id: string) {
  if (!mongoose.Types.ObjectId.isValid(id)) throw new AppError("VALIDATION_ERROR", "Invalid research conversation id.", 400);
  const item = await ResearchConversation.findOne({ _id: id, clinicianId });
  if (!item) throw new AppError("NOT_FOUND", "Research conversation not found.", 404);
  return item;
}

export async function GET(request: Request, context: Context) {
  const correlationId = getCorrelationId(request);
  try {
    const clinician = await requireApprovedClinician();
    const { conversationId } = await context.params;
    await connectDB();
    const item = await findOwned(clinician._id, conversationId);
    return NextResponse.json({ success: true, correlationId, data: { id: item._id.toString(), title: item.title, searchScope: item.searchScope, selectedDocumentIds: item.selectedDocumentIds, messages: item.messages, createdAt: item.createdAt, updatedAt: item.updatedAt } });
  } catch (error) { return errorResponse(error, correlationId); }
}

export async function PATCH(request: Request, context: Context) {
  const correlationId = getCorrelationId(request);
  try {
    const clinician = await requireApprovedClinician();
    const input = await readValidatedJson(request, conversationUpdateSchema);
    const { conversationId } = await context.params;
    await connectDB();
    const item = await findOwned(clinician._id, conversationId);
    if (input.selectedDocumentIds !== undefined) {
      if (input.searchScope === "selected" && input.selectedDocumentIds.length === 0) throw new AppError("VALIDATION_ERROR", "Select at least one indexed PDF for selected-document search.", 422);
      const owned = await ResearchDocument.countDocuments({ clinicianId: clinician._id, _id: { $in: input.selectedDocumentIds }, status: "indexed" });
      if (owned !== input.selectedDocumentIds.length) throw new AppError("FORBIDDEN", "One or more selected PDFs are unavailable.", 403);
      item.selectedDocumentIds = input.selectedDocumentIds;
      item.searchScope = input.searchScope ?? (input.selectedDocumentIds.length ? "selected" : "library");
    } else if (input.searchScope !== undefined) {
      if (input.searchScope === "selected" && item.selectedDocumentIds.length === 0) throw new AppError("VALIDATION_ERROR", "Select at least one indexed PDF first.", 422);
      item.searchScope = input.searchScope;
    }
    if (input.title !== undefined) item.title = input.title;
    await item.save();
    return NextResponse.json({ success: true, correlationId, data: { id: item._id.toString(), title: item.title, searchScope: item.searchScope, selectedDocumentIds: item.selectedDocumentIds, updatedAt: item.updatedAt } });
  } catch (error) { return errorResponse(error, correlationId); }
}

export async function DELETE(request: Request, context: Context) {
  const correlationId = getCorrelationId(request);
  try {
    const clinician = await requireApprovedClinician();
    const { conversationId } = await context.params;
    await connectDB();
    const item = await findOwned(clinician._id, conversationId);
    await ResearchConversation.deleteOne({ _id: item._id, clinicianId: clinician._id });
    return NextResponse.json({ success: true, correlationId, data: { deleted: true } });
  } catch (error) { return errorResponse(error, correlationId); }
}
