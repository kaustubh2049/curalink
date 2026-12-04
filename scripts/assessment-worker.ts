import { loadEnvConfig } from "@next/env";
import mongoose, { type HydratedDocument, type QueryFilter } from "mongoose";

import connectDB from "../src/server/db/mongodb";
import Assessment from "../src/server/models/Assessment";
import type { IAssessment } from "../src/server/models/Assessment";
import User from "../src/server/models/User";
import PatientProfile from "../src/server/models/PatientProfile";
import { generateAssessmentWithFallback } from "../src/server/ai/ai-provider";
import { logAssessmentOperation } from "../src/server/ai/assessment-logger";
import { reportSchema } from "../src/server/ai/assessment-report";

loadEnvConfig(process.cwd());

const POLL_INTERVAL = 3000;
const JOB_LOCK_MINUTES = 10;
const SAFE_FAILURE_MESSAGE =
  "We couldn't complete this assessment. Please try again later or start a new assessment.";

let stopping = false;

type ClaimedAssessment = HydratedDocument<IAssessment>;

const sleep = (ms: number) => new Promise((resolve) => setTimeout(resolve, ms));

async function claimNextAssessment(): Promise<{
  assessment: ClaimedAssessment;
  recoveredStaleLock: boolean;
} | null> {
  const staleLockTime = new Date(Date.now() - JOB_LOCK_MINUTES * 60 * 1000);
  const candidate = await Assessment.findOne({
    $or: [
      { status: "pending" },
      {
        status: "processing",
        $or: [
          { lockedAt: { $lt: staleLockTime } },
          { lockedAt: { $exists: false } },
        ],
      },
    ],
  })
    .sort({ createdAt: 1 })
    .select("_id status lockedAt");

  if (!candidate) {
    return null;
  }

  const recoveredStaleLock = candidate.status === "processing";
  const ownershipFilter: QueryFilter<IAssessment> = recoveredStaleLock
    ? {
        _id: candidate._id,
        status: "processing",
        ...(candidate.lockedAt
          ? { lockedAt: candidate.lockedAt }
          : { lockedAt: { $exists: false } }),
      }
    : { _id: candidate._id, status: "pending" };
  const lockTime = new Date();
  const assessment = await Assessment.findOneAndUpdate(
    ownershipFilter,
    {
      $set: {
        status: "processing",
        lockedAt: lockTime,
        processingStartedAt: lockTime,
        lastError: null,
      },
      $inc: { attempts: 1 },
    },
    { new: true },
  );

  return assessment ? { assessment, recoveredStaleLock } : null;
}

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

async function releaseUnstartedClaim(
  assessment: ClaimedAssessment,
): Promise<boolean> {
  const lockTime = assessment.lockedAt;
  if (!lockTime) {
    return false;
  }

  const update = await Assessment.updateOne(
    {
      _id: assessment._id,
      status: "processing",
      lockedAt: lockTime,
    },
    {
      $set: {
        status: "pending",
        lockedAt: null,
      },
    },
  );
  return update.modifiedCount > 0;
}

async function processAssessment(assessment: ClaimedAssessment): Promise<void> {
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

    if (!acceptedAt || acceptedAt <= revokedAt) {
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
          completedAt: new Date(),
          lockedAt: null,
          lastError: null,
        },
      },
    );

    if (update.modifiedCount === 0) {
      logAssessmentOperation(
        "WARN",
        "Assessment lock changed; this worker did not save its result.",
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
  } catch {
    try {
      const update = await markFailed(assessment._id, lockTime);
      if (update.modifiedCount === 0) {
        logAssessmentOperation(
          "WARN",
          "Assessment lock changed; this worker did not mark it failed.",
          assessmentId,
        );
        return;
      }
      logAssessmentOperation(
        "ERROR",
        `Assessment failed during ${stage}.`,
        assessmentId,
      );
    } catch {
      logAssessmentOperation(
        "ERROR",
        `Assessment failure state could not be saved after ${stage}.`,
        assessmentId,
      );
      throw new Error("Unable to persist assessment failure state.");
    }
  }
}

async function startWorker(): Promise<void> {
  logAssessmentOperation("INFO", "Assessment worker starting.");

  try {
    await connectDB();
    logAssessmentOperation("SUCCESS", "MongoDB connection successful.");

    let waitingLogged = false;
    while (!stopping) {
      try {
        const claimed = await claimNextAssessment();

        if (!claimed) {
          if (!waitingLogged) {
            logAssessmentOperation(
              "INFO",
              "Worker waiting for pending assessments.",
            );
            waitingLogged = true;
          }
          await sleep(POLL_INTERVAL);
          continue;
        }

        if (stopping) {
          const released = await releaseUnstartedClaim(claimed.assessment);
          logAssessmentOperation(
            released ? "INFO" : "WARN",
            released
              ? "Claim released because the worker is shutting down."
              : "Unstarted claim could not be released during shutdown.",
            claimed.assessment._id.toString(),
          );
          break;
        }

        const assessmentId = claimed.assessment._id.toString();
        waitingLogged = false;
        if (claimed.recoveredStaleLock) {
          logAssessmentOperation(
            "WARN",
            "Stale assessment lock detected and recovered.",
            assessmentId,
          );
        } else {
          logAssessmentOperation(
            "INFO",
            "Pending assessment discovered.",
            assessmentId,
          );
        }
        logAssessmentOperation(
          "SUCCESS",
          "Assessment successfully claimed.",
          assessmentId,
        );

        await processAssessment(claimed.assessment);
      } catch {
        logAssessmentOperation(
          "ERROR",
          "Worker could not claim or process the next assessment; retrying.",
        );
        await sleep(5000);
      }
    }
  } finally {
    if (mongoose.connection.readyState !== 0) {
      await mongoose.disconnect();
    }
    logAssessmentOperation("INFO", "Worker shutting down.");
  }
}

function requestShutdown(signal: "SIGINT" | "SIGTERM"): void {
  if (stopping) {
    return;
  }

  stopping = true;
  logAssessmentOperation(
    "INFO",
    `${signal} received; the current assessment will finish before shutdown.`,
  );
}

process.on("SIGINT", () => requestShutdown("SIGINT"));
process.on("SIGTERM", () => requestShutdown("SIGTERM"));

startWorker().catch(() => {
  logAssessmentOperation("ERROR", "Assessment worker could not start.");
  process.exitCode = 1;
});
