import { loadEnvConfig } from "@next/env";
import mongoose from "mongoose";

import connectDB from "../src/server/db/mongodb";
import Assessment from "../src/server/models/Assessment";
import User from "../src/server/models/User";
import PatientProfile from "../src/server/models/PatientProfile";

import { generateAssessmentReport } from "../src/server/ai/gemini";

loadEnvConfig(process.cwd());

const POLL_INTERVAL = 3000;
const JOB_LOCK_MINUTES = 10;

let stopping = false;

const sleep = (ms: number) => new Promise((resolve) => setTimeout(resolve, ms));

async function claimNextAssessment() {
  const staleLockTime = new Date(Date.now() - JOB_LOCK_MINUTES * 60 * 1000);

  return Assessment.findOneAndUpdate(
    {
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
    },
    {
      $set: {
        status: "processing",
        lockedAt: new Date(),
        processingStartedAt: new Date(),
        lastError: null,
      },
      $inc: { attempts: 1 },
    },
    {
      new: true,
      sort: { createdAt: 1 },
    },
  );
}

async function markFailed(
  assessmentId: mongoose.Types.ObjectId,
  lockTime: Date,
  message: string,
) {
  await Assessment.updateOne(
    {
      _id: assessmentId,
      status: "processing",
      lockedAt: lockTime,
    },
    {
      $set: {
        status: "failed",
        lastError: message.slice(0, 500),
        lockedAt: null,
      },
    },
  );
}

async function processAssessment(
  assessment: NonNullable<Awaited<ReturnType<typeof claimNextAssessment>>>,
) {
  const lockTime = assessment.lockedAt;

  if (!lockTime) {
    return;
  }

  try {
    // 1. Load the patient.
    const user = await User.findById(assessment.patientId);

    if (
      !user ||
      user.role !== "patient" ||
      user.status !== "active" ||
      user.onboardingStatus !== "complete"
    ) {
      throw new Error("Patient account is not eligible for processing.");
    }

    // 2. Verify that consent is still valid.
    const acceptedAt = user.aiProcessingConsentAcceptedAt?.getTime() ?? 0;

    const revokedAt = user.aiProcessingConsentRevokedAt?.getTime() ?? 0;

    if (!acceptedAt || acceptedAt <= revokedAt) {
      throw new Error("AI processing consent is missing or revoked.");
    }

    // 3. Load the patient's medical history.
    const profile = await PatientProfile.findOne({
      userId: user._id,
    }).lean();

    // 4. Generate the assessment report using Gemini.
    const report = await generateAssessmentReport(
      assessment,
      profile?.medicalContext,
    );

    // 5. Save the result only if this worker still owns the job.
    const update = await Assessment.updateOne(
      {
        _id: assessment._id,
        status: "processing",
        lockedAt: lockTime,
      },
      {
        $set: {
          status: "completed",
          result: report,
          completedAt: new Date(),
          lockedAt: null,
          lastError: null,
        },
      },
    );

    if (update.modifiedCount === 0) {
      console.warn(
        `Assessment ${assessment._id} was no longer owned by this worker.`,
      );
      return;
    }

    console.log(`Assessment ${assessment._id} completed.`);
  } catch (error) {
    const message =
      error instanceof Error ? error.message : "Assessment processing failed.";

    await markFailed(assessment._id, lockTime, message);

    console.error(`Assessment ${assessment._id} failed: ${message}`);
  }
}

async function startWorker() {
  await connectDB();

  console.log("CuraLink assessment worker started.");

  while (!stopping) {
    try {
      const assessment = await claimNextAssessment();

      if (!assessment) {
        await sleep(POLL_INTERVAL);
        continue;
      }

      console.log(`Processing assessment ${assessment._id}`);

      await processAssessment(assessment);
    } catch (error) {
      console.error("Worker error:", error);
      await sleep(5000);
    }
  }

  await mongoose.disconnect();
  console.log("Assessment worker stopped.");
}

process.on("SIGINT", () => {
  stopping = true;
});

process.on("SIGTERM", () => {
  stopping = true;
});

startWorker().catch((error) => {
  console.error("Unable to start assessment worker:", error);
  process.exitCode = 1;
});
