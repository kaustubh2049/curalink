import mongoose from "mongoose";
import { NextResponse } from "next/server";

import { requireRole } from "@/server/auth/guards";
import connectDB from "@/server/db/mongodb";
import { AppError, errorResponse, getCorrelationId } from "@/server/errors";
import Appointment from "@/server/models/Appointment";
import { isAppointmentJoinEligible } from "@/server/portal/appointments";

type Context = { params: Promise<{ appointmentId: string }> };

/** Recheck participant, accepted status, and the UTC join window before redirecting. */
export async function GET(request: Request, context: Context) {
  const correlationId = getCorrelationId(request);
  try {
    const user = await requireRole(["patient", "clinician"]);
    const { appointmentId } = await context.params;
    if (!mongoose.Types.ObjectId.isValid(appointmentId)) throw new AppError("VALIDATION_ERROR", "Invalid appointment id.", 400);
    await connectDB();
    const appointment = await Appointment.findById(appointmentId).select("patientId clinicianId type status startAt endAt meetUrl").lean();
    if (!appointment) throw new AppError("NOT_FOUND", "Appointment not found.", 404);
    const isParticipant = user.role === "patient"
      ? appointment.patientId.equals(user._id)
      : appointment.clinicianId.equals(user._id);
    if (!isParticipant) throw new AppError("FORBIDDEN", "This appointment is not available to your account.", 403);
    if (!isAppointmentJoinEligible(appointment)) throw new AppError("CONFLICT", "This meeting is only available during the scheduled appointment time.", 409);
    const url = new URL(appointment.meetUrl!);
    if (url.protocol !== "https:" || url.hostname !== "meet.google.com") throw new AppError("DEPENDENCY_UNAVAILABLE", "The appointment meeting link is unavailable.", 502);
    return NextResponse.redirect(url, { status: 302, headers: { "Cache-Control": "no-store, max-age=0" } });
  } catch (error) {
    return errorResponse(error, correlationId);
  }
}
