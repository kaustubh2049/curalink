import { NextResponse } from "next/server";
import connectDB from "@/server/db/mongodb";
import { requireApprovedClinician } from "@/server/auth/guards";
import Assessment from "@/server/models/Assessment";
import AssessmentShare from "@/server/models/AssessmentShare";
import AssessmentReview from "@/server/models/AssessmentReview";
import User from "@/server/models/User";
import { errorResponse, getCorrelationId } from "@/server/errors";

export async function GET(request: Request) {
  const correlationId = getCorrelationId(request);
  try {
    const clinician = await requireApprovedClinician();
    await connectDB();
    const shares = await AssessmentShare.find({ clinicianId: clinician._id, revokedAt: { $exists: false } }).select("assessmentId patientId").lean();
    const ids = shares.map((s) => s.assessmentId);
    const [assessments, reviews] = await Promise.all([
      Assessment.find({ _id: { $in: ids } }).select("patientId symptoms status result createdAt completedAt").sort({ createdAt: -1 }).lean(),
      AssessmentReview.find({ clinicianId: clinician._id, assessmentId: { $in: ids } }).select("assessmentId status updatedAt").lean(),
    ]);
    const patients = await User.find({ _id: { $in: [...new Set(assessments.map((a) => a.patientId.toString()))] } }).select("_id name").lean();
    const names = new Map(patients.map((p) => [p._id.toString(), p.name]));
    const byReview = new Map(reviews.map((r) => [r.assessmentId.toString(), r]));
    return NextResponse.json({ success: true, correlationId, data: assessments.map((a) => ({ id: a._id.toString(), patientId: a.patientId.toString(), patientName: names.get(a.patientId.toString()) ?? "Patient", symptoms: a.symptoms, status: a.status, report: a.result, createdAt: a.createdAt, review: byReview.get(a._id.toString()) ? { status: byReview.get(a._id.toString())!.status, updatedAt: byReview.get(a._id.toString())!.updatedAt } : null })) });
  } catch (error) { return errorResponse(error, correlationId); }
}
