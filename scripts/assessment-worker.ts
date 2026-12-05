import { loadEnvConfig } from "@next/env";
import mongoose, { type HydratedDocument, type QueryFilter } from "mongoose";

import connectDB from "../src/server/db/mongodb";
import Assessment from "../src/server/models/Assessment";
import type { IAssessment } from "../src/server/models/Assessment";
import { processAssessment } from "../src/server/assessments/process-assessment";
import { logAssessmentOperation } from "../src/server/ai/assessment-logger";

loadEnvConfig(process.cwd());

const POLL_INTERVAL = 3000;
const JOB_LOCK_MINUTES = 10;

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
