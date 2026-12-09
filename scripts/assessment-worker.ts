import { loadEnvConfig } from "@next/env";
import mongoose from "mongoose";

import connectDB from "../src/server/db/mongodb";
import { processAssessment } from "../src/server/assessments/process-assessment";
import { claimNextAssessment, releaseUnstartedClaim } from "../src/server/assessments/worker-claims";
import { logAssessmentOperation } from "../src/server/ai/assessment-logger";
import { createDueAppointmentReminders } from "../src/server/notifications/appointment-reminders";

loadEnvConfig(process.cwd());

const POLL_INTERVAL = 3000;
const APPOINTMENT_REMINDER_INTERVAL = 30_000;
let stopping = false;
let reminderTimer: ReturnType<typeof setInterval> | undefined;

const sleep = (ms: number) => new Promise((resolve) => setTimeout(resolve, ms));

async function startWorker(): Promise<void> {
  logAssessmentOperation("INFO", "Assessment worker starting.");

  try {
    await connectDB();
    logAssessmentOperation(
      "SUCCESS",
      `MongoDB connection successful [database:${mongoose.connection.name || "unknown"}].`,
    );

    const generateReminderBatch = async () => {
      try {
        const count = await createDueAppointmentReminders();
        if (count) logAssessmentOperation("SUCCESS", `Upcoming appointment reminders created [count:${count}].`);
      } catch {
        logAssessmentOperation("WARN", "Appointment reminder sweep failed; it will retry on the next worker cycle.");
      }
    };
    await generateReminderBatch();
    reminderTimer = setInterval(() => void generateReminderBatch(), APPOINTMENT_REMINDER_INTERVAL);
    reminderTimer.unref();

    let waitingLogged = false;
    let activeAssessmentId: string | undefined;
    while (!stopping) {
      try {
        const claimed = await claimNextAssessment();

        if (!claimed) {
          if (!waitingLogged) {
            logAssessmentOperation(
              "INFO",
              `Worker waiting for pending assessments [database:${mongoose.connection.name || "unknown"}].`,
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
        activeAssessmentId = assessmentId;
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
        activeAssessmentId = undefined;
      } catch (error) {
        const errorName = error instanceof Error ? error.name : "UnknownError";
        const errorCode =
          typeof error === "object" && error !== null && "code" in error &&
          (typeof error.code === "string" || typeof error.code === "number")
            ? String(error.code).slice(0, 60)
            : undefined;
        logAssessmentOperation(
          "ERROR",
          `Worker could not claim or process the next assessment; retrying [error:${errorName}]${errorCode ? ` [code:${errorCode}]` : ""}.`,
          activeAssessmentId,
        );
        activeAssessmentId = undefined;
        await sleep(5000);
      }
    }
  } finally {
    if (reminderTimer) clearInterval(reminderTimer);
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
