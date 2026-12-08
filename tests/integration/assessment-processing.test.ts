import { afterAll, beforeAll, beforeEach, describe, expect, it, vi } from "vitest";
import mongoose from "mongoose";
import { MongoMemoryServer } from "mongodb-memory-server";

const mocks = vi.hoisted(() => ({
  generateAssessmentWithFallback: vi.fn(),
  requireRole: vi.fn(),
  connectDB: vi.fn(),
}));

vi.mock("@/server/ai/ai-provider", () => ({
  generateAssessmentWithFallback: mocks.generateAssessmentWithFallback,
}));
vi.mock("@/server/auth/guards", () => ({ requireRole: mocks.requireRole }));
vi.mock("@/server/db/mongodb", () => ({ default: mocks.connectDB }));

import { processAssessment, processPendingAssessment } from "@/server/assessments/process-assessment";
import { claimNextAssessment } from "@/server/assessments/worker-claims";
import { POST as createAssessmentRoute } from "@/app/api/v1/assessments/route";
import { GET as getAssessmentRoute } from "@/app/api/v1/assessments/[assessmentId]/route";
import Assessment from "@/server/models/Assessment";
import User from "@/server/models/User";
import { AI_PROCESSING_CONSENT_VERSION } from "@/lib/ai-consent";

let mongo: MongoMemoryServer;

const generatedReport = {
  summary: "A test report",
  possibleExplanations: [],
  urgency: "routine" as const,
  urgencyReason: "Test only",
  warningSigns: [],
  recommendations: [],
  disclaimer: "Test only",
};

beforeAll(async () => {
  mongo = await MongoMemoryServer.create();
  await mongoose.connect(mongo.getUri());
});

beforeEach(async () => {
  await Promise.all([Assessment.deleteMany({}), User.deleteMany({})]);
  mocks.generateAssessmentWithFallback.mockReset();
  mocks.generateAssessmentWithFallback.mockResolvedValue({
    report: generatedReport,
    provider: "groq",
    model: "test-model",
  agentRuns: [
    { stage: "lakshan", provider: "groq", model: "test-model", status: "completed" },
    { stage: "suraksha", provider: "groq", model: "test-model", status: "completed" },
    { stage: "shodh", provider: "groq", model: "test-model", status: "completed" },
    { stage: "nidan", provider: "groq", model: "test-model", status: "completed" },
  ],
  });
  mocks.connectDB.mockResolvedValue(undefined);
  mocks.requireRole.mockReset();
});

afterAll(async () => {
  await mongoose.disconnect();
  await mongo.stop();
});

async function createPendingAssessment(suffix = "") {
  const acceptedAt = new Date();
  const user = await User.create({
    googleSubject: `assessment-processing-test${suffix}`,
    email: `assessment-processing${suffix}@example.com`,
    name: "Assessment Test",
    role: "patient",
    onboardingStatus: "complete",
    status: "active",
    aiProcessingConsentVersion: AI_PROCESSING_CONSENT_VERSION,
    aiProcessingConsentAcceptedAt: acceptedAt,
  });
  const assessment = await Assessment.create({
    patientId: user._id,
    symptoms: {
      primary: "Test symptom",
      additional: [],
      duration: "brief",
      severity: 1,
      onset: "unknown",
    },
    inputLanguage: "English",
    preferredLanguage: "English",
    status: "pending",
  });
  return assessment;
}

describe("automatic assessment processing", () => {
  it("allows only one concurrent worker to claim a pending assessment", async () => {
    const assessment = await createPendingAssessment();

    const [first, second] = await Promise.all([
      claimNextAssessment(),
      claimNextAssessment(),
    ]);
    const claims = [first, second].filter((claim) => claim !== null);
    const saved = await Assessment.findById(assessment._id).lean();

    expect(claims).toHaveLength(1);
    expect(saved?.status).toBe("processing");
    expect(saved?.attempts).toBe(1);
    expect(claims[0]?.recoveredStaleLock).toBe(false);
  });

  it("recovers an assessment with a stale processing lock", async () => {
    const assessment = await createPendingAssessment();
    const staleLock = new Date(Date.now() - 11 * 60 * 1000);
    await Assessment.updateOne(
      { _id: assessment._id },
      { $set: { status: "processing", lockedAt: staleLock } },
    );

    const claim = await claimNextAssessment();
    const saved = await Assessment.findById(assessment._id).lean();

    expect(claim?.recoveredStaleLock).toBe(true);
    expect(saved?.status).toBe("processing");
    expect(saved?.attempts).toBe(1);
    expect(saved?.lockedAt?.getTime()).toBeGreaterThan(staleLock.getTime());
  });

  it("continues claiming later assessments after one assessment fails", async () => {
    const failedAssessment = await createPendingAssessment("-first");
    const nextAssessment = await createPendingAssessment("-second");
    mocks.generateAssessmentWithFallback
      .mockRejectedValueOnce(new Error("synthetic provider failure"))
      .mockResolvedValueOnce({
        report: generatedReport,
        provider: "groq",
        model: "test-model",
        agentRuns: [
          { stage: "lakshan", provider: "groq", model: "test-model", status: "completed" },
          { stage: "suraksha", provider: "groq", model: "test-model", status: "completed" },
          { stage: "shodh", provider: "none", model: "not-run", status: "skipped" },
          { stage: "nidan", provider: "groq", model: "test-model", status: "completed" },
        ],
      });

    const firstClaim = await claimNextAssessment();
    expect(firstClaim?.assessment._id.toString()).toBe(failedAssessment._id.toString());
    await processAssessment(firstClaim!.assessment);

    const nextClaim = await claimNextAssessment();
    expect(nextClaim?.assessment._id.toString()).toBe(nextAssessment._id.toString());
    await processAssessment(nextClaim!.assessment);

    const [failedSaved, completedSaved] = await Promise.all([
      Assessment.findById(failedAssessment._id).lean(),
      Assessment.findById(nextAssessment._id).lean(),
    ]);
    expect(failedSaved?.status).toBe("failed");
    expect(completedSaved?.status).toBe("completed");
    expect(mocks.generateAssessmentWithFallback).toHaveBeenCalledTimes(2);
  });

  it("preserves the patient pending-to-completed status and report retrieval flow", async () => {
    const acceptedAt = new Date();
    const user = await User.create({
      googleSubject: "assessment-queue-flow-test",
      email: "assessment-queue-flow@example.com",
      name: "Assessment Flow Test",
      role: "patient",
      onboardingStatus: "complete",
      status: "active",
      aiProcessingConsentVersion: AI_PROCESSING_CONSENT_VERSION,
      aiProcessingConsentAcceptedAt: acceptedAt,
    });
    mocks.requireRole.mockResolvedValue(user);
    const request = new Request("http://localhost/api/v1/assessments", {
      method: "POST",
      headers: { "Content-Type": "application/json" },
      body: JSON.stringify({
        symptoms: {
          primary: "Synthetic mild headache",
          additional: [],
          duration: "brief",
          severity: 1,
          onset: "gradual",
        },
        inputLanguage: "English",
        preferredLanguage: "English",
      }),
    });

    const submitted = await createAssessmentRoute(request);
    const submissionBody = await submitted.json();
    const assessmentId = submissionBody.data.assessmentId as string;
    expect(submitted.status).toBe(202);
    expect(submissionBody.data.status).toBe("pending");

    const readStatus = () => getAssessmentRoute(
      new Request(`http://localhost/api/v1/assessments/${assessmentId}`),
      { params: Promise.resolve({ assessmentId }) },
    );
    const pendingResponse = await readStatus();
    expect((await pendingResponse.json()).data.status).toBe("pending");

    const workerClaim = await claimNextAssessment();
    expect(workerClaim?.assessment._id.toString()).toBe(assessmentId);
    expect(workerClaim?.assessment.status).toBe("processing");
    const processingResponse = await readStatus();
    const processingRecord = (await processingResponse.json()).data;
    expect(processingRecord.status).toBe("processing");
    expect(processingRecord.processingStartedAt).toBeTruthy();
    await processAssessment(workerClaim!.assessment);

    const completedResponse = await readStatus();
    const completedBody = await completedResponse.json();
    expect(completedBody.data.status).toBe("completed");
    expect(completedBody.data.result.summary).toBe(generatedReport.summary);
    expect(completedBody.data.agentRuns.map((run: { stage: string }) => run.stage)).toEqual([
      "lakshan", "suraksha", "shodh", "nidan",
    ]);
  });

  it("claims once and stores the generated result", async () => {
    const assessment = await createPendingAssessment();

    await Promise.all([
      processPendingAssessment(assessment._id.toString()),
      processPendingAssessment(assessment._id.toString()),
    ]);

    const saved = await Assessment.findById(assessment._id).lean();
    expect(mocks.generateAssessmentWithFallback).toHaveBeenCalledTimes(1);
    expect(saved?.status).toBe("completed");
    expect(saved?.attempts).toBe(1);
    expect(saved?.result?.summary).toBe(generatedReport.summary);
    expect(saved?.aiProvider).toBe("groq");
    expect(saved?.aiModel).toBe("test-model");
    expect(saved?.agentRuns).toHaveLength(4);
    expect(saved?.completedAt).toBeInstanceOf(Date);
  });

  it("preserves the existing failed status update when generation fails", async () => {
    const assessment = await createPendingAssessment();
    mocks.generateAssessmentWithFallback.mockRejectedValue(
      new Error("provider failure"),
    );

    await processPendingAssessment(assessment._id.toString());

    const saved = await Assessment.findById(assessment._id).lean();
    expect(saved?.status).toBe("failed");
    expect(saved?.lastError).toContain("couldn't complete this assessment");
    expect(saved?.lockedAt).toBeNull();
  });
});
