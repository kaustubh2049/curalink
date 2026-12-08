import type { HydratedDocument, QueryFilter } from "mongoose";

import Assessment from "@/server/models/Assessment";
import type { IAssessment } from "@/server/models/Assessment";

const JOB_LOCK_MINUTES = 10;

export type ClaimedAssessment = HydratedDocument<IAssessment>;

/** Atomically claims the oldest pending item or recovers one stale processing lock. */
export async function claimNextAssessment(): Promise<{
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

  if (!candidate) return null;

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
    { returnDocument: "after" },
  );

  return assessment ? { assessment, recoveredStaleLock } : null;
}

/** Releases a claim the worker acquired but had not started processing before shutdown. */
export async function releaseUnstartedClaim(
  assessment: ClaimedAssessment,
): Promise<boolean> {
  const lockTime = assessment.lockedAt;
  if (!lockTime) return false;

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
