import { NextResponse } from "next/server";
import connectDB from "@/server/db/mongodb";
import { requireApprovedClinician, requireRole } from "@/server/auth/guards";
import User from "@/server/models/User";
import Notification from "@/server/models/Notification";
import { getSupabaseUser, isConversationParticipant, messagingStorageError } from "@/server/portal/supabase";
import { getMessagingIdentity } from "@/server/auth/session";
import { messageCreateSchema } from "@/server/portal/validation";
import { AppError, errorResponse, getCorrelationId } from "@/server/errors";
import { readValidatedJson } from "@/server/validation/request";

type Context = { params: Promise<{ conversationId: string }> };
async function participant(conversationId: string, user: Awaited<ReturnType<typeof requireRole>>) {
  if (!/^[0-9a-f-]{36}$/i.test(conversationId)) throw new AppError("VALIDATION_ERROR", "Invalid conversation id.", 400);
  const identity = getMessagingIdentity(user);
  const supabase = getSupabaseUser(identity.accessToken);
  const { data, error } = await supabase.from("conversations").select("id,patient_id,clinician_id,patient_auth_id,clinician_auth_id").eq("id", conversationId).maybeSingle();
  if (error) throw messagingStorageError(error);
  if (!data || !isConversationParticipant(data, identity.userId)) throw new AppError("FORBIDDEN", "This conversation is not available to your account.", 403);
  if ((user.role === "patient" && data.patient_auth_id !== identity.userId) || (user.role === "clinician" && data.clinician_auth_id !== identity.userId)) throw new AppError("FORBIDDEN", "Conversation role does not match the authenticated participant.", 403);
  return { supabase, conversation: data, identity };
}

export async function GET(request: Request, context: Context) {
  const correlationId = getCorrelationId(request);
  try {
    const user = await requireRole(["patient", "clinician"]);
    if (user.role === "clinician") await requireApprovedClinician(user);
    const { conversationId } = await context.params;
    const { supabase, conversation } = await participant(conversationId, user);
    const { data, error } = await supabase.from("messages").select("id,conversation_id,sender_auth_id,content,is_read,created_at,read_at").eq("conversation_id", conversation.id).order("created_at", { ascending: true }).limit(500);
    if (error) throw messagingStorageError(error);
    return NextResponse.json({ success: true, correlationId, data: (data ?? []).map((message) => ({ ...message, sender_id: message.sender_auth_id })) });
  } catch (error) { return errorResponse(error, correlationId); }
}

export async function POST(request: Request, context: Context) {
  const correlationId = getCorrelationId(request);
  try {
    const input = await readValidatedJson(request, messageCreateSchema);
    const user = await requireRole(["patient", "clinician"]);
    if (user.role === "clinician") await requireApprovedClinician(user);
    const { conversationId } = await context.params;
    const { supabase, conversation, identity } = await participant(conversationId, user);
    const { data: message, error } = await supabase.from("messages").insert({ conversation_id: conversation.id, sender_id: user._id.toString(), sender_auth_id: identity.userId, content: input.content }).select("id,conversation_id,sender_auth_id,content,is_read,created_at,read_at").single();
    if (error || !message) throw error ? messagingStorageError(error) : new AppError("DEPENDENCY_UNAVAILABLE", "Message could not be sent.", 503);
    const recipient = user._id.toString() === conversation.patient_id ? conversation.clinician_id : conversation.patient_id;
    await connectDB();
    const recipientUser = await User.findById(recipient).select("role");
    await Notification.create({ recipientId: recipient, kind: "message", title: "New message", detail: "You received a message from your CuraLink care partner.", href: recipientUser?.role === "clinician" ? "/clinician/messages" : "/patient/messages" }).catch(() => undefined);
    return NextResponse.json({ success: true, correlationId, data: { ...message, sender_id: message.sender_auth_id } }, { status: 201 });
  } catch (error) { return errorResponse(error, correlationId); }
}

export async function PATCH(request: Request, context: Context) {
  const correlationId = getCorrelationId(request);
  try {
    const user = await requireRole(["patient", "clinician"]);
    if (user.role === "clinician") await requireApprovedClinician(user);
    const { conversationId } = await context.params;
    const { supabase, conversation, identity } = await participant(conversationId, user);
    const { error } = await supabase.from("messages").update({ is_read: true, read_at: new Date().toISOString() }).eq("conversation_id", conversation.id).neq("sender_auth_id", identity.userId).eq("is_read", false);
    if (error) throw messagingStorageError(error);
    return NextResponse.json({ success: true, correlationId, data: { read: true } });
  } catch (error) { return errorResponse(error, correlationId); }
}
