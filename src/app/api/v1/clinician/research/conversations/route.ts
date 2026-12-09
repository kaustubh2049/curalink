import { NextResponse } from "next/server";
import { requireApprovedClinician } from "@/server/auth/guards";
import connectDB from "@/server/db/mongodb";
import { errorResponse, getCorrelationId } from "@/server/errors";
import ResearchConversation from "@/server/models/ResearchConversation";
import { conversationCreateSchema } from "@/server/rag/validation";
import { readValidatedJson } from "@/server/validation/request";

export async function GET(request: Request) {
  const correlationId = getCorrelationId(request);
  try {
    const clinician = await requireApprovedClinician();
    await connectDB();
    const conversations = await ResearchConversation.find({ clinicianId: clinician._id })
      .select("title searchScope selectedDocumentIds messages createdAt updatedAt")
      .sort({ updatedAt: -1 }).limit(100).lean();
    return NextResponse.json({ success: true, correlationId, data: conversations.map((item) => ({
      id: item._id.toString(), title: item.title, searchScope: item.searchScope,
      selectedDocumentIds: item.selectedDocumentIds, messageCount: item.messages.length,
      createdAt: item.createdAt, updatedAt: item.updatedAt,
    })) });
  } catch (error) { return errorResponse(error, correlationId); }
}

export async function POST(request: Request) {
  const correlationId = getCorrelationId(request);
  try {
    const clinician = await requireApprovedClinician();
    const input = await readValidatedJson(request, conversationCreateSchema);
    await connectDB();
    const item = await ResearchConversation.create({ clinicianId: clinician._id, title: input.title ?? "New research conversation", selectedDocumentIds: [], searchScope: "library", messages: [] });
    return NextResponse.json({ success: true, correlationId, data: { id: item._id.toString(), title: item.title, searchScope: item.searchScope, selectedDocumentIds: item.selectedDocumentIds, messages: [], createdAt: item.createdAt, updatedAt: item.updatedAt } }, { status: 201 });
  } catch (error) { return errorResponse(error, correlationId); }
}
