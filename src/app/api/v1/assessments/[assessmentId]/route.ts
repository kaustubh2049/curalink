import mongoose from "mongoose";
import { NextResponse } from "next/server";

import connectDB from "@/server/db/mongodb";
import { requireRole } from "@/server/auth/guards";
import { AppError, errorResponse, getCorrelationId } from "@/server/errors";

import Assessment from "@/server/models/Assessment";
import AssessmentReview from "@/server/models/AssessmentReview";
import User from "@/server/models/User";

interface RouteContext {
  params: Promise<{ assessmentId: string }>;
}

export async function GET(request: Request, context: RouteContext) {
  const correlationId = getCorrelationId(request);
  let requestedAssessmentId: string | null = null;

  try {
    const user = await requireRole(["patient"]);

    const { assessmentId } = await context.params;
    requestedAssessmentId = assessmentId;

    if (!mongoose.Types.ObjectId.isValid(assessmentId)) {
      throw new AppError("VALIDATION_ERROR", "Invalid assessment ID.", 400);
    }

    await connectDB();

    const assessment = await Assessment.findOne({
      _id: assessmentId,
      patientId: user._id,
    })
      .select(
        "symptoms inputLanguage preferredLanguage status result createdAt processingStartedAt completedAt lastError agentRuns.stage agentRuns.provider agentRuns.model agentRuns.status",
      )
      .lean();

    if (!assessment) {
      throw new AppError("NOT_FOUND", "Assessment not found.", 404);
    }

    const reviews = await AssessmentReview.find({
      assessmentId: assessment._id,
      patientId: user._id,
      notes: { $regex: /\S/ },
    }).select("clinicianId notes status updatedAt").sort({ updatedAt: -1 }).lean();
    const clinicians = await User.find({ _id: { $in: reviews.map((review) => review.clinicianId) } })
      .select("_id name")
      .lean();
    const clinicianNames = new Map(clinicians.map((clinician) => [clinician._id.toString(), clinician.name]));

    const resultExists = assessment.result != null;
    const resultIsEmpty =
      assessment.result == null
        ? null
        : Object.keys(assessment.result).length === 0;
    console.info("[assessment-read]", {
      assessmentId,
      database: mongoose.connection.name,
      status: assessment.status,
      resultExists,
      resultIsEmpty,
      responseStatus: 200,
    });

    return NextResponse.json({
      success: true,
      correlationId,
      data: {
        ...assessment,
        clinicianReviews: reviews.map((review) => ({
          clinicianName: clinicianNames.get(review.clinicianId.toString()) ?? "Your clinician",
          notes: review.notes,
          status: review.status,
          updatedAt: review.updatedAt.toISOString(),
        })),
      },
    });
  } catch (error) {
    const response = errorResponse(error, correlationId);
    console.warn("[assessment-read]", {
      assessmentId: requestedAssessmentId,
      database:
        mongoose.connection.readyState === 1 ? mongoose.connection.name : null,
      status: null,
      resultExists: false,
      resultIsEmpty: null,
      responseStatus: response.status,
    });
    return response;
  }
}
