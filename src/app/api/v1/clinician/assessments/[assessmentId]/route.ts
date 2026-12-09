import mongoose from "mongoose";
import { NextResponse } from "next/server";
import connectDB from "@/server/db/mongodb";
import { requireApprovedClinician } from "@/server/auth/guards";
import Assessment from "@/server/models/Assessment";
import AssessmentShare from "@/server/models/AssessmentShare";
import AssessmentReview from "@/server/models/AssessmentReview";
import Notification from "@/server/models/Notification";
import Appointment from "@/server/models/Appointment";
import { assessmentReviewSchema } from "@/server/portal/validation";
import { AppError, errorResponse, getCorrelationId } from "@/server/errors";
import { readValidatedJson } from "@/server/validation/request";

type Context = { params: Promise<{ assessmentId: string }> };
export async function GET(request: Request, context: Context) {
  const correlationId = getCorrelationId(request);
  try {
    const clinician = await requireApprovedClinician();
    const { assessmentId } = await context.params;
    if (!mongoose.Types.ObjectId.isValid(assessmentId)) throw new AppError("VALIDATION_ERROR", "Invalid assessment id.", 400);
    await connectDB();
    const share = await AssessmentShare.findOne({ assessmentId, clinicianId: clinician._id, revokedAt: { $exists: false } }).lean();
    if (!share) throw new AppError("FORBIDDEN", "The patient has not shared this assessment with you.", 403);
    const [assessment, relationship, review] = await Promise.all([
      Assessment.findById(assessmentId).select("patientId symptoms inputLanguage preferredLanguage status result createdAt completedAt").lean(),
      Appointment.exists({ patientId: share.patientId, clinicianId: clinician._id, status: { $in: ["accepted", "completed"] } }),
      AssessmentReview.findOne({ assessmentId, clinicianId: clinician._id }).lean(),
    ]);
    if (!assessment || !relationship) throw new AppError("FORBIDDEN", "This patient relationship is no longer active.", 403);
    return NextResponse.json({ success: true, correlationId, data: { assessment, clinicianReview: review ? { notes: review.notes, status: review.status, updatedAt: review.updatedAt } : null } });
  } catch (error) { return errorResponse(error, correlationId); }
}

export async function PATCH(request: Request, context: Context) {
  const correlationId = getCorrelationId(request);
  try {
    const input = await readValidatedJson(request, assessmentReviewSchema);
    const clinician = await requireApprovedClinician();
    const { assessmentId } = await context.params;
    if (!mongoose.Types.ObjectId.isValid(assessmentId)) throw new AppError("VALIDATION_ERROR", "Invalid assessment id.", 400);
    await connectDB();
    const share = await AssessmentShare.findOne({ assessmentId, clinicianId: clinician._id, revokedAt: { $exists: false } }).select("patientId");
    if (!share || !(await Appointment.exists({ patientId: share.patientId, clinicianId: clinician._id, status: { $in: ["accepted", "completed"] } }))) throw new AppError("FORBIDDEN", "The patient has not granted access to this assessment.", 403);
    const previousReview = await AssessmentReview.findOne({ assessmentId, clinicianId: clinician._id }).select("notes").lean();
    const review = await AssessmentReview.findOneAndUpdate({ assessmentId, clinicianId: clinician._id }, { $set: { patientId: share.patientId, notes: input.notes, status: input.status, completedAt: input.status === "completed" ? new Date() : undefined } }, { upsert: true, new: true, runValidators: true });
    if (input.notes.trim() && previousReview?.notes.trim() !== input.notes.trim()) {
      const href = `/assessments/${encodeURIComponent(assessmentId)}`;
      const dedupeKey = `assessment-review:${assessmentId}:${clinician._id}:${review.updatedAt.getTime()}`;
      try {
        await Notification.create({
          recipientId: share.patientId,
          kind: "assessment",
          title: "Your clinician added a review",
          detail: "A clinician added notes to your shared assessment. Open the report to view the review.",
          href,
          dedupeKey,
        });
      } catch (notificationError) {
        // A notification failure must not turn a successfully saved clinical review into an error.
        console.error("[clinical-review] patient notification could not be created", {
          assessmentId,
          code: notificationError && typeof notificationError === "object" && "code" in notificationError ? notificationError.code : undefined,
        });
      }
    }
    return NextResponse.json({ success: true, correlationId, data: { notes: review.notes, status: review.status, updatedAt: review.updatedAt } });
  } catch (error) { return errorResponse(error, correlationId); }
}
