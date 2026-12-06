import { NextResponse } from "next/server";
import connectDB from "@/server/db/mongodb";
import { requireRole } from "@/server/auth/guards";
import Appointment from "@/server/models/Appointment";
import ClinicianProfile from "@/server/models/ClinicianProfile";
import PatientDataShare from "@/server/models/PatientDataShare";
import Notification from "@/server/models/Notification";
import { z } from "zod";
import { errorResponse, getCorrelationId, AppError } from "@/server/errors";
import { readValidatedJson } from "@/server/validation/request";

const schema = z.object({ clinicianId: z.string().regex(/^[a-f\d]{24}$/i), shareProfile: z.boolean().optional(), shareRecords: z.boolean().optional() }).strict().refine((value) => value.shareProfile !== undefined || value.shareRecords !== undefined);
export async function GET(request: Request) {
  const correlationId = getCorrelationId(request);
  try {
    const patient = await requireRole(["patient"]);
    await connectDB();
    const shares = await PatientDataShare.find({ patientId: patient._id, revokedAt: { $exists: false } }).select("clinicianId profileShared recordsShared grantedAt").lean();
    return NextResponse.json({ success: true, correlationId, data: shares.map((s) => ({ clinicianId: s.clinicianId.toString(), profileShared: s.profileShared, recordsShared: s.recordsShared ?? false, grantedAt: s.grantedAt })) });
  } catch (error) { return errorResponse(error, correlationId); }
}
export async function POST(request: Request) {
  const correlationId = getCorrelationId(request);
  try {
    const input = await readValidatedJson(request, schema);
    const patient = await requireRole(["patient"]);
    await connectDB();
    const clinician = await ClinicianProfile.findOne({ userId: input.clinicianId, verificationStatus: "approved" }).select("userId");
    if (!clinician) throw new AppError("NOT_FOUND", "Approved clinician not found.", 404);
    if (!(await Appointment.exists({ patientId: patient._id, clinicianId: clinician.userId, status: { $in: ["accepted", "completed"] } }))) throw new AppError("FORBIDDEN", "You can share information only with a clinician connected through an accepted appointment.", 403);
    const $set: Record<string, unknown> = { grantedAt: new Date() };
    if (input.shareProfile !== undefined) $set.profileShared = input.shareProfile;
    if (input.shareRecords !== undefined) $set.recordsShared = input.shareRecords;
    await PatientDataShare.findOneAndUpdate({ patientId: patient._id, clinicianId: clinician.userId }, { $set, $unset: { revokedAt: 1 } }, { upsert: true, runValidators: true });
    const sharing = input.shareRecords ?? input.shareProfile;
    await Notification.create({ recipientId: clinician.userId, kind: "assessment", title: input.shareRecords !== undefined ? (input.shareRecords ? "Patient shared medical records" : "Patient revoked medical record access") : (sharing ? "Patient shared profile details" : "Patient updated profile sharing"), detail: input.shareRecords !== undefined ? (input.shareRecords ? "A patient explicitly shared uploaded medical records with you." : "A patient revoked your access to uploaded medical records.") : (sharing ? "A patient explicitly shared selected profile details with you." : "A patient changed their profile sharing permission."), href: "/clinician/medical-records" }).catch(() => undefined);
    return NextResponse.json({ success: true, correlationId, data: { profileShared: input.shareProfile, recordsShared: input.shareRecords } });
  } catch (error) { return errorResponse(error, correlationId); }
}
export async function DELETE(request: Request) {
  const correlationId = getCorrelationId(request);
  try {
    const input = await readValidatedJson(request, z.object({ clinicianId: z.string().regex(/^[a-f\d]{24}$/i) }).strict());
    const patient = await requireRole(["patient"]);
    await connectDB();
    await PatientDataShare.updateOne({ patientId: patient._id, clinicianId: input.clinicianId, revokedAt: { $exists: false } }, { $set: { revokedAt: new Date(), profileShared: false, recordsShared: false } });
    return NextResponse.json({ success: true, correlationId, data: { revoked: true } });
  } catch (error) { return errorResponse(error, correlationId); }
}

