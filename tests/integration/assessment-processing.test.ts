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
    aiProcessingConsentVersion: "v1",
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
