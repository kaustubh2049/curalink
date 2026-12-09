import mongoose from "mongoose";
import { randomUUID } from "node:crypto";
import { NextResponse } from "next/server";
import connectDB from "@/server/db/mongodb";
import { requireApprovedClinician, requireUser } from "@/server/auth/guards";
import Appointment from "@/server/models/Appointment";
import CalendarConnection from "@/server/models/CalendarConnection";
import ClinicianProfile from "@/server/models/ClinicianProfile";
import Notification from "@/server/models/Notification";
import User from "@/server/models/User";
import { appointmentDecisionSchema } from "@/server/portal/validation";
import { assertAppointmentAvailability, releaseAppointmentTime, reserveAppointmentTime } from "@/server/portal/appointments";
import { createCalendarEvent, deleteCalendarEvent, updateCalendarEvent } from "@/server/portal/google-calendar";
import { AppError, errorResponse, getCorrelationId } from "@/server/errors";
import { readValidatedJson } from "@/server/validation/request";
import { removeAppointmentReminders } from "@/server/notifications/appointment-reminders";

type Context = { params: Promise<{ appointmentId: string }> };
export async function PATCH(request: Request, context: Context) {
  const correlationId = getCorrelationId(request);
  let reservation: Awaited<ReturnType<typeof reserveAppointmentTime>> | undefined;
  let token: string | undefined;
  let calendarEventId: string | undefined;
  let calendarOwnerId: string | undefined;
  try {
    const input = await readValidatedJson(request, appointmentDecisionSchema);
    const user = await requireUser();
    const { appointmentId } = await context.params;
    if (!mongoose.Types.ObjectId.isValid(appointmentId)) throw new AppError("VALIDATION_ERROR", "Invalid appointment id.", 400);
    await connectDB();
    const appointment = await Appointment.findById(appointmentId).select("+calendarEventId");
    if (!appointment) throw new AppError("NOT_FOUND", "Appointment not found.", 404);
    const clinicianSide = user.role === "clinician" && appointment.clinicianId.equals(user._id);
    const patientSide = user.role === "patient" && appointment.patientId.equals(user._id);
    if (!clinicianSide && !patientSide) throw new AppError("FORBIDDEN", "This appointment is not available to your account.", 403);

    const notify = async (recipientId: mongoose.Types.ObjectId, title: string, detail: string) =>
      Notification.create({ recipientId, kind: "appointment", title, detail, href: user.role === "patient" ? "/clinician/appointments" : "/patient/appointments" }).catch(() => undefined);

    if (input.action === "accept") {
      if (!clinicianSide) throw new AppError("FORBIDDEN", "Only the clinician can accept an appointment.", 403);
      await requireApprovedClinician();
      if (appointment.status !== "pending") throw new AppError("CONFLICT", "Only pending appointments can be accepted.", 409);
      const profile = await ClinicianProfile.findOne({ userId: user._id, verificationStatus: "approved" });
      if (!profile) throw new AppError("FORBIDDEN", "Approved clinician access is required.", 403);
      assertAppointmentAvailability(profile, appointment);
      const lockToken = randomUUID();
      const locked = await Appointment.findOneAndUpdate({
        _id: appointment._id, status: "pending",
        $or: [{ acceptanceToken: { $exists: false } }, { acceptanceStartedAt: { $lt: new Date(Date.now() - 120_000) } }],
      }, { $set: { acceptanceToken: lockToken, acceptanceStartedAt: new Date() } }, { new: true }).select("+calendarEventId");
      if (!locked) throw new AppError("CONFLICT", "Another request is already processing this appointment.", 409);
      token = lockToken;
      reservation = await reserveAppointmentTime(locked, user._id, locked.startAt, locked.endAt);
      const patient = await User.findById(locked.patientId).select("email");
      const clinician = await User.findById(locked.clinicianId).select("email");
      calendarOwnerId = user._id.toString();
      let event: { eventId: string; meetUrl?: string } | undefined;
      if (locked.type === "online") {
        if (!(await CalendarConnection.exists({ userId: user._id }))) throw new AppError("CONFLICT", "Connect Google Calendar before accepting an online appointment.", 409);
        event = await createCalendarEvent({ userId: user._id.toString(), appointmentId: locked._id.toString(), type: locked.type, startAt: locked.startAt, endAt: locked.endAt, timezone: locked.timezone, patientEmail: patient?.email ?? "", clinicianEmail: clinician?.email ?? "" });
      } else if (await CalendarConnection.exists({ userId: user._id })) {
        event = await createCalendarEvent({ userId: user._id.toString(), appointmentId: locked._id.toString(), type: locked.type, startAt: locked.startAt, endAt: locked.endAt, timezone: locked.timezone, clinicAddress: locked.clinicAddress, patientEmail: patient?.email ?? "", clinicianEmail: clinician?.email ?? "" }).catch(() => undefined);
      }
      calendarEventId = event?.eventId;
      const accepted = await Appointment.findOneAndUpdate({ _id: locked._id, status: "pending", acceptanceToken: lockToken }, {
        $set: { status: "accepted", calendarEventId: event?.eventId, meetUrl: event?.meetUrl },
        $unset: { acceptanceToken: 1, acceptanceStartedAt: 1 },
      }, { new: true });
      if (!accepted) throw new AppError("CONFLICT", "Appointment state changed before acceptance completed.", 409);
      await reservation.commit();
      reservation = undefined;
      token = undefined;
      calendarEventId = undefined;
      await notify(accepted.patientId, "Appointment accepted", "Your clinician accepted the appointment request.");
      return NextResponse.json({ success: true, correlationId, data: { status: accepted.status, meetUrl: accepted.meetUrl } });
    }

    if (input.action === "reject") {
      if (!clinicianSide) throw new AppError("FORBIDDEN", "Only the clinician can reject an appointment.", 403);
      await requireApprovedClinician();
      const result = await Appointment.findOneAndUpdate({ _id: appointment._id, status: "pending" }, { $set: { status: "rejected", rejectionReason: input.reason } }, { new: true });
      if (!result) throw new AppError("CONFLICT", "Only pending requests can be rejected.", 409);
      await releaseAppointmentTime(result._id);
      await notify(result.patientId, "Appointment request declined", input.reason ? `Reason: ${input.reason}` : "The clinician declined the requested time.");
      return NextResponse.json({ success: true, correlationId, data: { status: result.status } });
    }

    if (input.action === "propose") {
      if (!clinicianSide) throw new AppError("FORBIDDEN", "Only the clinician can propose a new time.", 403);
      await requireApprovedClinician();
      if (appointment.status !== "accepted") throw new AppError("CONFLICT", "Only accepted appointments can be rescheduled.", 409);
      const profile = await ClinicianProfile.findOne({ userId: user._id, verificationStatus: "approved" });
      if (!profile) throw new AppError("FORBIDDEN", "Approved clinician access is required.", 403);
      assertAppointmentAvailability(profile, { ...appointment.toObject(), startAt: input.startAt, endAt: input.endAt });
      reservation = await reserveAppointmentTime(appointment, user._id, input.startAt, input.endAt);
      const result = await Appointment.findOneAndUpdate({ _id: appointment._id, status: "accepted" }, { $set: { status: "reschedule_requested", proposedStartAt: input.startAt, proposedEndAt: input.endAt } }, { new: true });
      if (!result) throw new AppError("CONFLICT", "Appointment state changed before the proposal was saved.", 409);
      reservation = undefined;
      await removeAppointmentReminders(result._id);
      await notify(result.patientId, "New appointment time proposed", "Review the proposed appointment time in your appointments.");
      return NextResponse.json({ success: true, correlationId, data: { status: result.status, proposedStartAt: result.proposedStartAt, proposedEndAt: result.proposedEndAt } });
    }

    if (input.action === "accept_reschedule") {
      if (!patientSide) throw new AppError("FORBIDDEN", "Only the patient can accept a proposed time.", 403);
      if (appointment.status !== "reschedule_requested" || !appointment.proposedStartAt || !appointment.proposedEndAt) throw new AppError("CONFLICT", "There is no proposed time to accept.", 409);
      const profile = await ClinicianProfile.findOne({ userId: appointment.clinicianId, verificationStatus: "approved" });
      if (!profile) throw new AppError("FORBIDDEN", "Clinician is no longer approved.", 403);
      assertAppointmentAvailability(profile, { ...appointment.toObject(), startAt: appointment.proposedStartAt, endAt: appointment.proposedEndAt });
      reservation = await reserveAppointmentTime(appointment, appointment.clinicianId, appointment.proposedStartAt, appointment.proposedEndAt);
      if (appointment.type === "online" && !appointment.calendarEventId) throw new AppError("DEPENDENCY_UNAVAILABLE", "The online appointment has no Calendar event to reschedule.", 502);
      if (appointment.calendarEventId) await updateCalendarEvent(appointment.clinicianId.toString(), appointment.calendarEventId, appointment.proposedStartAt, appointment.proposedEndAt, appointment.timezone);
      const result = await Appointment.findOneAndUpdate({ _id: appointment._id, status: "reschedule_requested" }, {
        $set: { status: "accepted", startAt: appointment.proposedStartAt, endAt: appointment.proposedEndAt },
        $unset: { proposedStartAt: 1, proposedEndAt: 1 },
      }, { new: true });
      if (!result) throw new AppError("CONFLICT", "Appointment state changed before rescheduling completed.", 409);
      await reservation.commit(); reservation = undefined;
      await removeAppointmentReminders(result._id);
      await notify(result.clinicianId, "Patient accepted new appointment time", "The appointment schedule was updated.");
      return NextResponse.json({ success: true, correlationId, data: { status: result.status, startAt: result.startAt, endAt: result.endAt } });
    }

    if (input.action === "cancel") {
      if (!["pending", "accepted", "reschedule_requested"].includes(appointment.status)) throw new AppError("CONFLICT", "This appointment can no longer be cancelled.", 409);
      if (appointment.status !== "pending" && appointment.startAt <= new Date()) throw new AppError("CONFLICT", "An appointment cannot be cancelled after its start time.", 409);
      if (appointment.calendarEventId) await deleteCalendarEvent(appointment.clinicianId.toString(), appointment.calendarEventId);
      const result = await Appointment.findOneAndUpdate({ _id: appointment._id, status: appointment.status }, { $set: { status: "cancelled" }, $unset: { meetUrl: 1, proposedStartAt: 1, proposedEndAt: 1 } }, { new: true });
      if (!result) throw new AppError("CONFLICT", "Appointment state changed before cancellation completed.", 409);
      await releaseAppointmentTime(result._id);
      await removeAppointmentReminders(result._id);
      await notify(user.role === "patient" ? result.clinicianId : result.patientId, "Appointment cancelled", "An appointment was cancelled.");
      return NextResponse.json({ success: true, correlationId, data: { status: result.status } });
    }

    if (input.action === "complete") {
      if (!clinicianSide) throw new AppError("FORBIDDEN", "Only the clinician can complete an appointment.", 403);
      await requireApprovedClinician();
      if (appointment.endAt > new Date()) throw new AppError("CONFLICT", "An appointment can be completed after its scheduled end time.", 409);
      const result = await Appointment.findOneAndUpdate({ _id: appointment._id, status: "accepted" }, { $set: { status: "completed" } }, { new: true });
      if (!result) throw new AppError("CONFLICT", "Only accepted appointments can be completed.", 409);
      await releaseAppointmentTime(result._id);
      await notify(result.patientId, "Appointment completed", "Your clinician marked the appointment complete.");
      return NextResponse.json({ success: true, correlationId, data: { status: result.status } });
    }
    throw new AppError("VALIDATION_ERROR", "Unsupported appointment action.", 422);
  } catch (error) {
    await reservation?.rollback().catch(() => undefined);
    if (token && mongoose.Types.ObjectId.isValid((await context.params).appointmentId)) {
      await Appointment.updateOne({ _id: (await context.params).appointmentId, acceptanceToken: token }, { $unset: { acceptanceToken: 1, acceptanceStartedAt: 1 } }).catch(() => undefined);
    }
    if (calendarEventId && calendarOwnerId) await deleteCalendarEvent(calendarOwnerId, calendarEventId).catch(() => undefined);
    return errorResponse(error, correlationId);
  }
}
