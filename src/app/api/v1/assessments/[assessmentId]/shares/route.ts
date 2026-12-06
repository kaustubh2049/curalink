import mongoose from "mongoose";
import { NextResponse } from "next/server";
import connectDB from "@/server/db/mongodb";
import { requireRole } from "@/server/auth/guards";
import Assessment from "@/server/models/Assessment";
import AssessmentShare from "@/server/models/AssessmentShare";
import Appointment from "@/server/models/Appointment";
import ClinicianProfile from "@/server/models/ClinicianProfile";
import Notification from "@/server/models/Notification";
import { assessmentShareSchema } from "@/server/portal/validation";
import { AppError, errorResponse, getCorrelationId } from "@/server/errors";
import { readValidatedJson } from "@/server/validation/request";

type Context = { params: Promise<{ assessmentId: string }> };
export async function GET(request: Request, context: Context) {
  const correlationId = getCorrelationId(request);
  try {
    const patient = await requireRole(["patient"]);
    const { assessmentId } = await context.params;
    if (!mongoose.Types.ObjectId.isValid(assessmentId)) throw new AppError("VALIDATION_ERROR", "Invalid assessment id.", 400);
    await connectDB();
    if (!(await Assessment.exists({ _id: assessmentId, patientId: patient._id }))) throw new AppError("NOT_FOUND", "Assessment not found.", 404);
    const shares = await AssessmentShare.find({ assessmentId, patientId: patient._id, revokedAt: { $exists: false } }).select("clinicianId grantedAt").lean();
    return NextResponse.json({ success: true, correlationId, data: shares.map((s) => ({ clinicianId: s.clinicianId.toString(), grantedAt: s.grantedAt })) });
  } catch (error) { return errorResponse(error, correlationId); }
}

export async function POST(request: Request, context: Context) {
  const correlationId = getCorrelationId(request);
  try {
    const input = await readValidatedJson(request, assessmentShareSchema);
    const patient = await requireRole(["patient"]);
    const { assessmentId } = await context.params;
    if (!mongoose.Types.ObjectId.isValid(assessmentId)) throw new AppError("VALIDATION_ERROR", "Invalid assessment id.", 400);
    await connectDB();
    const [assessment, clinician] = await Promise.all([
      Assessment.findOne({ _id: assessmentId, patientId: patient._id }).select("_id"),
      ClinicianProfile.findOne({ userId: input.clinicianId, verificationStatus: "approved" }).select("userId"),
    ]);
    if (!assessment) throw new AppError("NOT_FOUND", "Assessment not found.", 404);
    if (!clinician) throw new AppError("NOT_FOUND", "Approved clinician not found.", 404);
    if (!(await Appointment.exists({ patientId: patient._id, clinicianId: clinician.userId, status: { $in: ["accepted", "completed"] } }))) throw new AppError("FORBIDDEN", "You can share reports only with a clinician connected through an accepted appointment.", 403);
    await AssessmentShare.findOneAndUpdate({ assessmentId, clinicianId: clinician.userId }, { $set: { patientId: patient._id, grantedAt: new Date() }, $unset: { revokedAt: 1 } }, { upsert: true, runValidators: true });
    await Notification.create({ recipientId: clinician.userId, kind: "assessment", title: "Patient shared an assessment", detail: "A patient granted you access to an AI-generated assessment report.", href: "/clinician/assessment-reviews" });
    return NextResponse.json({ success: true, correlationId, data: { shared: true, assessmentId, clinicianId: clinician.userId.toString() } }, { status: 201 });
  } catch (error) { return errorResponse(error, correlationId); }
}

export async function DELETE(request: Request, context: Context) {
  const correlationId = getCorrelationId(request);
  try {
    const input = await readValidatedJson(request, assessmentShareSchema);
    const patient = await requireRole(["patient"]);
    const { assessmentId } = await context.params;
    if (!mongoose.Types.ObjectId.isValid(assessmentId)) throw new AppError("VALIDATION_ERROR", "Invalid assessment id.", 400);
    await connectDB();
    if (!(await Assessment.exists({ _id: assessmentId, patientId: patient._id }))) throw new AppError("NOT_FOUND", "Assessment not found.", 404);
    await AssessmentShare.updateOne({ assessmentId, patientId: patient._id, clinicianId: input.clinicianId, revokedAt: { $exists: false } }, { $set: { revokedAt: new Date() } });
    return NextResponse.json({ success: true, correlationId, data: { shared: false } });
  } catch (error) { return errorResponse(error, correlationId); }
}
