import { NextResponse } from "next/server";
import connectDB from "@/server/db/mongodb";
import { requireRole } from "@/server/auth/guards";
import Appointment from "@/server/models/Appointment";
import ClinicianProfile from "@/server/models/ClinicianProfile";
import User from "@/server/models/User";
import Notification from "@/server/models/Notification";
import { appointmentCreateSchema } from "@/server/portal/validation";
import { assertAppointmentAvailability, isAppointmentJoinEligible, reserveAppointmentTime } from "@/server/portal/appointments";
import { AppError, errorResponse, getCorrelationId } from "@/server/errors";
import { readValidatedJson } from "@/server/validation/request";

export async function GET(request: Request) {
  const correlationId = getCorrelationId(request);
  try {
    const user = await requireRole(["patient", "clinician"]);
    await connectDB();
    const page = Math.max(1, Number(new URL(request.url).searchParams.get("page") ?? 1));
    const filter = user.role === "patient" ? { patientId: user._id } : { clinicianId: user._id };
    const records = await Appointment.find(filter).sort({ startAt: -1 }).skip((page - 1) * 50).limit(50).lean();
    const ids = records.map((a) => user.role === "patient" ? a.clinicianId : a.patientId);
    const users = await User.find({ _id: { $in: ids } }).select("name email").lean();
    const userMap = new Map(users.map((u) => [u._id.toString(), u]));
    const now = new Date();
    return NextResponse.json({ success: true, correlationId, data: records.map((a) => ({
      id: a._id.toString(), patientId: a.patientId.toString(), clinicianId: a.clinicianId.toString(),
      otherPartyName: userMap.get((user.role === "patient" ? a.clinicianId : a.patientId).toString())?.name ?? "",
      type: a.type, startAt: a.startAt, endAt: a.endAt, timezone: a.timezone, reason: a.reason,
      status: a.status, rejectionReason: a.rejectionReason,
      proposedStartAt: a.proposedStartAt, proposedEndAt: a.proposedEndAt,
      canJoinMeeting: isAppointmentJoinEligible(a, now),
      meetingLinkConfigured: a.status === "accepted" && a.type === "online" && Boolean(a.meetUrl),
      appointmentEnded: a.status === "accepted" && a.endAt <= now,
      clinicAddress: a.type === "offline" ? a.clinicAddress : undefined,
    })) });
  } catch (error) { return errorResponse(error, correlationId); }
}

export async function POST(request: Request) {
  const correlationId = getCorrelationId(request);
  try {
    const input = await readValidatedJson(request, appointmentCreateSchema);
    const patient = await requireRole(["patient"]);
    await connectDB();
    const clinician = await ClinicianProfile.findOne({ userId: input.clinicianId, verificationStatus: "approved", directoryVisibility: true });
    const clinicianUser = await User.findOne({ _id: input.clinicianId, status: "active" }).select("_id");
    if (!clinician || !clinicianUser) throw new AppError("NOT_FOUND", "Approved clinician not found.", 404);
    assertAppointmentAvailability(clinician, input);
    if (await Appointment.exists({ clinicianId: clinician.userId, status: { $in: ["pending", "accepted", "reschedule_requested"] }, startAt: { $lt: input.endAt }, endAt: { $gt: input.startAt } })) {
      throw new AppError("CONFLICT", "This time has a pending or confirmed appointment. Choose another available slot.", 409);
    }
    const appointment = await Appointment.create({
      patientId: patient._id, clinicianId: clinician.userId, type: input.type,
      startAt: input.startAt, endAt: input.endAt, timezone: input.timezone,
      reason: input.reason, status: "pending", clinicAddress: clinician.clinicAddress,
    });
    try {
      await reserveAppointmentTime(appointment, clinician.userId, appointment.startAt, appointment.endAt);
    } catch (error) {
      await Appointment.deleteOne({ _id: appointment._id });
      throw error;
    }
    await Notification.create({ recipientId: clinician.userId, kind: "appointment", title: "New appointment request", detail: "A patient requested a consultation. Review the request in Appointments.", href: "/clinician/appointments" }).catch(() => undefined);
    return NextResponse.json({ success: true, correlationId, data: { appointmentId: appointment._id.toString(), status: appointment.status } }, { status: 201 });
  } catch (error) { return errorResponse(error, correlationId); }
}
