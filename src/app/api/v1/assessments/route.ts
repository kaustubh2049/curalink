import { NextResponse } from "next/server";

import connectDB from "@/server/db/mongodb";
import { requireRole } from "@/server/auth/guards";
import Assessment from "@/server/models/Assessment";
import { processPendingAssessment } from "@/server/assessments/process-assessment";

import { AppError, errorResponse, getCorrelationId } from "@/server/errors";

import { readValidatedJson } from "@/server/validation/request";
import { symptomAssessmentCreateSchema } from "@/server/validation/schemas";
import { AI_PROCESSING_CONSENT_VERSION } from "@/lib/ai-consent";

export async function GET(request: Request) {
  const correlationId = getCorrelationId(request);

  try {
    const user = await requireRole(["patient"]);
    await connectDB();

    const assessments = await Assessment.find({ patientId: user._id })
      .select(
        "status symptoms.primary symptoms.severity createdAt completedAt result.urgency",
      )
      .sort({ createdAt: -1 })
      .lean();

    return NextResponse.json({
      success: true,
      correlationId,
      data: assessments.map((assessment) => ({
        assessmentId: assessment._id.toString(),
        primarySymptom: assessment.symptoms.primary,
        severity: assessment.symptoms.severity,
        status: assessment.status,
        urgency: assessment.result?.urgency ?? null,
        createdAt: assessment.createdAt.toISOString(),
        completedAt: assessment.completedAt?.toISOString() ?? null,
      })),
    });
  } catch (error) {
    return errorResponse(error, correlationId);
  }
}

export async function POST(request: Request) {
  const correlationId = getCorrelationId(request);

  try {
    // 1. Validate the submitted information.
    const input = await readValidatedJson(
      request,
      symptomAssessmentCreateSchema,
    );

    // 2. Only authenticated patients can submit assessments.
    const user = await requireRole(["patient"]);

    // 3. Require consent before persisting a submission.
    const acceptedAt = user.aiProcessingConsentAcceptedAt?.getTime() ?? 0;
    const revokedAt = user.aiProcessingConsentRevokedAt?.getTime() ?? 0;
    if (
      acceptedAt <= revokedAt ||
      user.aiProcessingConsentVersion !== AI_PROCESSING_CONSENT_VERSION
    ) {
      throw new AppError(
        "FORBIDDEN",
        "AI processing consent is required.",
        403,
      );
    }

    // 4. Connect to MongoDB.
    await connectDB();

    // 5. Save the assessment.
    const assessment = await Assessment.create({
      patientId: user._id,
      symptoms: input.symptoms,
      inputLanguage: input.inputLanguage,
      preferredLanguage: input.preferredLanguage,
      status: "pending",
    });
    // 6. Claim and process this record through the worker's existing pipeline.
    // The atomic pending-to-processing transition prevents a worker/API race.
    await processPendingAssessment(assessment._id.toString());
    const processedAssessment = await Assessment.findById(assessment._id)
      .select("status")
      .lean();

    // 7. Return the record's latest status so the status page can load its result.
    return NextResponse.json(
      {
        success: true,
        correlationId,
        data: {
          assessmentId: assessment._id.toString(),
          status: processedAssessment?.status ?? assessment.status,
          createdAt: assessment.createdAt,
        },
      },
      { status: 201 },
    );
  } catch (error) {
    return errorResponse(error, correlationId);
  }
}
