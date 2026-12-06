import { NextResponse } from "next/server";
import connectDB from "@/server/db/mongodb";
import { requireApprovedClinician, requireRole } from "@/server/auth/guards";
import Appointment from "@/server/models/Appointment";
import User from "@/server/models/User";
import { getSupabaseAdmin, getSupabaseUser, messagingStorageError } from "@/server/portal/supabase";
import { getMessagingIdentity } from "@/server/auth/session";
import { conversationCreateSchema } from "@/server/portal/validation";
import { readValidatedJson } from "@/server/validation/request";
import { AppError, errorResponse, getCorrelationId } from "@/server/errors";

function clientRoleGuard(role: string) {
  if (role !== "patient" && role !== "clinician") throw new AppError("FORBIDDEN", "Only patients and clinicians can access messaging.", 403);
}

export async function GET(request: Request) {
  const correlationId = getCorrelationId(request);
  try {
    const user = await requireRole(["patient", "clinician"]);
    if (user.role === "clinician") await requireApprovedClinician(user);
    const identity = getMessagingIdentity(user);
    const supabase = getSupabaseUser(identity.accessToken);
    const field = user.role === "patient" ? "patient_auth_id" : "clinician_auth_id";
    const { data, error } = await supabase.from("conversations").select("id,patient_auth_id,clinician_auth_id,appointment_id,last_message,last_message_at,updated_at").eq(field, identity.userId).order("updated_at", { ascending: false });
    if (error) throw messagingStorageError(error);
    await connectDB();
    const ids = [...new Set((data ?? []).map((c) => user.role === "patient" ? c.clinician_auth_id : c.patient_auth_id))];
    const users = await User.find({ supabaseAuthUserId: { $in: ids } }).select("supabaseAuthUserId name image").lean();
    const names = new Map(users.map((u) => [u.supabaseAuthUserId!, { name: u.name, image: u.image }]));
    return NextResponse.json({ success: true, correlationId, data: (data ?? []).map((c) => ({ id: c.id, appointmentId: c.appointment_id, lastMessage: c.last_message, lastMessageAt: c.last_message_at, otherParty: names.get(user.role === "patient" ? c.clinician_auth_id : c.patient_auth_id) ?? { name: "CuraLink user" } })) });
  } catch (error) { return errorResponse(error, correlationId); }
}

export async function POST(request: Request) {
  const correlationId = getCorrelationId(request);
  try {
    const user = await requireRole(["patient", "clinician"]);
    clientRoleGuard(user.role);
    if (user.role === "clinician") await requireApprovedClinician(user);
    const body = await readValidatedJson(request, conversationCreateSchema);
    await connectDB();
    const appointment = await Appointment.findOne({ _id: body.appointmentId, status: { $in: ["accepted", "completed"] }, ...(user.role === "patient" ? { patientId: user._id } : { clinicianId: user._id }) });
    if (!appointment) throw new AppError("FORBIDDEN", "Messaging is available only to participants of an accepted appointment.", 403);
    const identity = getMessagingIdentity(user);
    const [patient, clinician] = await Promise.all([
      User.findById(appointment.patientId).select("supabaseAuthUserId"),
      User.findById(appointment.clinicianId).select("supabaseAuthUserId"),
    ]);
    if (!patient?.supabaseAuthUserId || !clinician?.supabaseAuthUserId || user.supabaseAuthUserId !== identity.userId) {
      throw new AppError("CONFLICT", "Both appointment participants must reconnect messaging by signing out and back in.", 409);
    }
    const supabase = getSupabaseUser(identity.accessToken);
    const existing = await supabase.from("conversations").select("id").eq("appointment_id", appointment._id.toString()).maybeSingle();
    if (existing.error) throw messagingStorageError(existing.error);
    let conversationId = existing.data?.id;
    if (!conversationId) {
      const created = await getSupabaseAdmin().from("conversations").insert({ patient_id: appointment.patientId.toString(), clinician_id: appointment.clinicianId.toString(), patient_auth_id: patient.supabaseAuthUserId, clinician_auth_id: clinician.supabaseAuthUserId, appointment_id: appointment._id.toString() }).select("id").single();
      if (created.error?.code === "23505") {
        const retry = await supabase.from("conversations").select("id").eq("appointment_id", appointment._id.toString()).single();
        if (retry.error || !retry.data) throw messagingStorageError(retry.error);
        conversationId = retry.data?.id;
      } else if (created.error) throw messagingStorageError(created.error);
      else conversationId = created.data.id;
    }
    return NextResponse.json({ success: true, correlationId, data: { id: conversationId } }, { status: existing.data ? 200 : 201 });
  } catch (error) { return errorResponse(error, correlationId); }
}
