import mongoose from "mongoose";
import { NextResponse } from "next/server";
import connectDB from "@/server/db/mongodb";
import { requireApprovedClinician } from "@/server/auth/guards";
import Appointment from "@/server/models/Appointment";
import PatientDataShare from "@/server/models/PatientDataShare";
import AssessmentShare from "@/server/models/AssessmentShare";
import Assessment from "@/server/models/Assessment";
import PatientProfile from "@/server/models/PatientProfile";
import User from "@/server/models/User";
import PatientRecord from "@/server/models/PatientRecord";
import { AppError, errorResponse, getCorrelationId } from "@/server/errors";

export async function GET(request: Request, context: { params: Promise<{ patientId: string }> }) {
  const correlationId = getCorrelationId(request);
  try {
    const clinician = await requireApprovedClinician();
    const { patientId } = await context.params;
    if (!mongoose.Types.ObjectId.isValid(patientId)) throw new AppError("VALIDATION_ERROR", "Invalid patient id.", 400);
    await connectDB();
    if (!(await Appointment.exists({ patientId, clinicianId: clinician._id, status: { $in: ["accepted", "completed"] } }))) throw new AppError("FORBIDDEN", "This patient is not connected to your account.", 403);
    const [user, dataShare, sharedReports] = await Promise.all([
      User.findById(patientId).select("name image"),
      PatientDataShare.findOne({ patientId, clinicianId: clinician._id, revokedAt: { $exists: false } }).lean(),
      AssessmentShare.find({ patientId, clinicianId: clinician._id, revokedAt: { $exists: false } }).select("assessmentId").lean(),
    ]);
    if (!user) throw new AppError("NOT_FOUND", "Patient not found.", 404);
    const reports = await Assessment.find({ _id: { $in: sharedReports.map((s) => s.assessmentId) }, patientId }).select("symptoms status result createdAt completedAt").sort({ createdAt: -1 }).lean();
    const profile = dataShare?.profileShared ? await PatientProfile.findOne({ userId: patientId }).select("locale region medicalContext") : null;
    const records = dataShare?.recordsShared ? await PatientRecord.find({ patientId }).select("displayName originalName contentType sizeBytes createdAt").sort({ createdAt: -1 }).lean() : [];
    return NextResponse.json({ success: true, correlationId, data: { id: user._id.toString(), name: user.name, image: user.image, profileShared: Boolean(dataShare?.profileShared), profile: dataShare?.profileShared && profile ? { locale: profile.locale, region: profile.region, medicalContext: profile.medicalContext } : null, recordsShared: Boolean(dataShare?.recordsShared), records: records.map((record) => ({ id: record._id.toString(), displayName: record.displayName, fileName: record.originalName, contentType: record.contentType, sizeBytes: record.sizeBytes, createdAt: record.createdAt, downloadUrl: `/api/v1/records/${record._id}` })), sharedAssessments: reports.map((a) => ({ id: a._id.toString(), symptoms: a.symptoms, status: a.status, report: a.result, createdAt: a.createdAt, completedAt: a.completedAt })) } });
  } catch (error) { return errorResponse(error, correlationId); }
}
