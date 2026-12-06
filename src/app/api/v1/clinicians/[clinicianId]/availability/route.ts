import mongoose from "mongoose";
import { NextResponse } from "next/server";
import connectDB from "@/server/db/mongodb";
import { requireRole } from "@/server/auth/guards";
import Appointment from "@/server/models/Appointment";
import AppointmentSlot from "@/server/models/AppointmentSlot";
import ClinicianProfile from "@/server/models/ClinicianProfile";
import { getScheduledStarts } from "@/server/portal/appointments";
import { AppError, errorResponse, getCorrelationId } from "@/server/errors";

type Context = { params: Promise<{ clinicianId: string }> };
export async function GET(request: Request, context: Context) {
  const correlationId = getCorrelationId(request);
  try {
    await requireRole(["patient"]);
    const { clinicianId } = await context.params;
    if (!mongoose.Types.ObjectId.isValid(clinicianId)) throw new AppError("VALIDATION_ERROR", "Invalid clinician id.", 400);
    const date = new URL(request.url).searchParams.get("date") ?? "";
    const parsedDate = new Date(`${date}T00:00:00Z`);
    if (!/^\d{4}-\d{2}-\d{2}$/.test(date) || Number.isNaN(parsedDate.getTime()) || parsedDate.toISOString().slice(0, 10) !== date) throw new AppError("VALIDATION_ERROR", "Select a valid appointment date.", 422);
    await connectDB();
    const profile = await ClinicianProfile.findOne({ userId: clinicianId, verificationStatus: "approved", directoryVisibility: true }).select("weeklyAvailability consultationTypes").lean();
    if (!profile) throw new AppError("NOT_FOUND", "Approved clinician not found.", 404);
    const candidates = getScheduledStarts(profile as never, date);
    if (!candidates.length) return NextResponse.json({ success: true, correlationId, data: [] });
    const bucketMs = 15 * 60_000;
    const targetBuckets = [...new Map(candidates.flatMap((candidate) => {
      const dates: Date[] = [];
      for (let t = candidate.startAt.getTime(); t < candidate.endAt.getTime(); t += bucketMs) dates.push(new Date(t));
      return dates.map((d) => [d.getTime(), d] as const);
    })).values()];
    const [held, existing] = await Promise.all([
      AppointmentSlot.find({ clinicianId, startsAt: { $in: targetBuckets } }).select("startsAt").lean(),
      Appointment.find({ clinicianId, status: { $in: ["pending", "accepted", "reschedule_requested"] }, startAt: { $lt: candidates[candidates.length - 1].endAt }, endAt: { $gt: candidates[0].startAt } }).select("startAt endAt proposedStartAt proposedEndAt").lean(),
    ]);
    const heldTimes = new Set(held.map((slot) => slot.startsAt.getTime()));
    const slots = candidates.filter((candidate) => {
      for (let t = candidate.startAt.getTime(); t < candidate.endAt.getTime(); t += bucketMs) if (heldTimes.has(t)) return false;
      return !existing.some((appointment) => {
        const originalOverlap = candidate.startAt < appointment.endAt && candidate.endAt > appointment.startAt;
        const proposedOverlap = appointment.proposedStartAt && appointment.proposedEndAt && candidate.startAt < appointment.proposedEndAt && candidate.endAt > appointment.proposedStartAt;
        return originalOverlap || proposedOverlap;
      });
    });
    return NextResponse.json({ success: true, correlationId, data: slots });
  } catch (error) { return errorResponse(error, correlationId); }
}
