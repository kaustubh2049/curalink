import { afterAll, beforeAll, beforeEach, describe, expect, it, vi } from "vitest";
import mongoose from "mongoose";
import { MongoMemoryServer } from "mongodb-memory-server";

const mocks = vi.hoisted(() => ({
  generateAssessmentWithFallback: vi.fn(),
}));

vi.mock("@/server/ai/ai-provider", () => ({
  generateAssessmentWithFallback: mocks.generateAssessmentWithFallback,
}));

import { processPendingAssessment } from "@/server/assessments/process-assessment";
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
    { stage: "bhasha", provider: "groq", model: "test-model", status: "completed" },
    { stage: "lakshan", provider: "groq", model: "test-model", status: "completed" },
    { stage: "suraksha", provider: "groq", model: "test-model", status: "completed" },
    { stage: "shodh", provider: "groq", model: "test-model", status: "completed" },
    { stage: "nidan", provider: "groq", model: "test-model", status: "completed" },
  ],
  });
});

afterAll(async () => {
  await mongoose.disconnect();
  await mongo.stop();
});

async function createPendingAssessment() {
  const acceptedAt = new Date();
  const user = await User.create({
    googleSubject: "assessment-processing-test",
    email: "assessment-processing@example.com",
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
    expect(saved?.agentRuns).toHaveLength(5);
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
