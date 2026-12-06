import mongoose, { type HydratedDocument } from "mongoose";

import Assessment from "@/server/models/Assessment";
import type { IAssessment } from "@/server/models/Assessment";
import User from "@/server/models/User";
import PatientProfile from "@/server/models/PatientProfile";
import { generateAssessmentWithFallback } from "@/server/ai/ai-provider";
import { logAssessmentOperation } from "@/server/ai/assessment-logger";
import { reportSchema } from "@/server/ai/assessment-report";
import { AI_PROCESSING_CONSENT_VERSION } from "@/lib/ai-consent";
import { isZodError, logZodDiagnostics } from "@/server/assessments/diagnostics";

const SAFE_FAILURE_MESSAGE =
  "We couldn't complete this assessment. Please try again later or start a new assessment.";

type ClaimedAssessment = HydratedDocument<IAssessment>;

async function markFailed(
  assessmentId: mongoose.Types.ObjectId,
  lockTime: Date,
) {
  return Assessment.updateOne(
    {
      _id: assessmentId,
      status: "processing",
      lockedAt: lockTime,
    },
    {
      $set: {
        status: "failed",
        lastError: SAFE_FAILURE_MESSAGE,
        lockedAt: null,
      },
    },
  );
}

/** Atomically claims a pending record and runs the existing assessment pipeline. */
export async function processPendingAssessment(
  assessmentId: string,
): Promise<void> {
  const lockTime = new Date();
  const assessment = await Assessment.findOneAndUpdate(
    { _id: assessmentId, status: "pending" },
    {
      $set: {
        status: "processing",
        lockedAt: lockTime,
        processingStartedAt: lockTime,
        lastError: null,
      },
      $inc: { attempts: 1 },
    },
    { returnDocument: "after" },
  );

  if (!assessment) {
    return;
  }

  await processAssessment(assessment);
}

export async function processAssessment(
  assessment: ClaimedAssessment,
): Promise<void> {
  const lockTime = assessment.lockedAt;
  const assessmentId = assessment._id.toString();

  if (!lockTime) {
    logAssessmentOperation(
      "ERROR",
      "Claimed assessment has no processing lock.",
      assessmentId,
    );
    return;
  }

  let stage = "patient account verification";

  try {
    logAssessmentOperation(
      "INFO",
      "Patient account verification started.",
      assessmentId,
    );
    const user = await User.findById(assessment.patientId);

    if (
      !user ||
      user.role !== "patient" ||
      user.status !== "active" ||
      user.onboardingStatus !== "complete"
    ) {
      throw new Error("Patient account is not eligible for processing.");
    }
    logAssessmentOperation(
      "SUCCESS",
      "Patient account verification successful.",
      assessmentId,
    );

    stage = "AI consent verification";
    logAssessmentOperation(
      "INFO",
      "AI consent verification started.",
      assessmentId,
    );
    const acceptedAt = user.aiProcessingConsentAcceptedAt?.getTime() ?? 0;
    const revokedAt = user.aiProcessingConsentRevokedAt?.getTime() ?? 0;

    if (
      !acceptedAt ||
      acceptedAt <= revokedAt ||
      user.aiProcessingConsentVersion !== AI_PROCESSING_CONSENT_VERSION
    ) {
      throw new Error("AI processing consent is missing or revoked.");
    }
    logAssessmentOperation(
      "SUCCESS",
      "AI consent verification successful.",
      assessmentId,
    );

    stage = "medical context retrieval";
    logAssessmentOperation(
      "INFO",
      "Medical context retrieval started.",
      assessmentId,
    );
    const profile = await PatientProfile.findOne({
      userId: user._id,
    }).lean();
    logAssessmentOperation(
      "SUCCESS",
      "Medical context retrieval completed.",
      assessmentId,
    );

    stage = "AI generation";
    logAssessmentOperation("INFO", "AI generation started.", assessmentId);
    const generated = await generateAssessmentWithFallback(
      assessment,
      profile?.medicalContext,
      assessmentId,
    );

    stage = "AI response validation";
    logAssessmentOperation(
      "INFO",
      "AI response validation started.",
      assessmentId,
    );
    const validation = reportSchema.safeParse(generated.report);
    if (!validation.success) {
      logZodDiagnostics(validation.error, "final report validation", "AssessmentReport", assessmentId, generated.report);
      throw new Error("AI provider returned an invalid report.");
    }
    logAssessmentOperation(
      "SUCCESS",
      "AI response validation successful.",
      assessmentId,
    );

    const update = await Assessment.updateOne(
      {
        _id: assessment._id,
        status: "processing",
        lockedAt: lockTime,
      },
      {
        $set: {
          status: "completed",
          result: validation.data,
          aiProvider: generated.provider,
          aiModel: generated.model,
          agentRuns: generated.agentRuns,
          completedAt: new Date(),
          lockedAt: null,
          lastError: null,
        },
      },
    );

    if (update.modifiedCount === 0) {
      logAssessmentOperation(
        "WARN",
        "Assessment lock changed; this processor did not save its result.",
        assessmentId,
      );
      return;
    }

    logAssessmentOperation("SUCCESS", "Report saved successfully.", assessmentId);
    logAssessmentOperation(
      "SUCCESS",
      `Assessment completed using ${generated.provider} (${generated.model}).`,
      assessmentId,
    );
  } catch (error) {
    // Avoid logging provider/database messages that could include sensitive data.
    const errorType = error instanceof Error ? error.name : "UnknownError";
    if (isZodError(error)) {
      logZodDiagnostics(error, stage, "assessment processing", assessmentId);
    }
    try {
      const update = await markFailed(assessment._id, lockTime);
      if (update.modifiedCount === 0) {
        logAssessmentOperation(
          "WARN",
          "Assessment lock changed; this processor did not mark it failed.",
          assessmentId,
        );
        return;
      }
      logAssessmentOperation(
        "ERROR",
        `Assessment failed during ${stage} (${errorType}); safe failure state saved.`,
        assessmentId,
      );
    } catch (saveError) {
      const saveErrorType =
        saveError instanceof Error ? saveError.name : "UnknownError";
      logAssessmentOperation(
        "ERROR",
        `Assessment failure state could not be saved after ${stage} (${saveErrorType}).`,
        assessmentId,
      );
      throw new Error("Unable to persist assessment failure state.");
    }
  }
}
