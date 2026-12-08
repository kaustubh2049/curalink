import { afterAll, beforeAll, beforeEach, describe, expect, it } from "vitest";
import mongoose from "mongoose";
import { MongoMemoryServer } from "mongodb-memory-server";

import { AI_PROCESSING_CONSENT_VERSION } from "@/lib/ai-consent";
import { reportSchema } from "@/server/ai/assessment-report";
import { processPendingAssessment } from "@/server/assessments/process-assessment";
import Assessment from "@/server/models/Assessment";
import User from "@/server/models/User";
import { loadLocalIntegrationEnv } from "./load-local-integration-env";

const enabled = process.env.RUN_ASSESSMENT_PIPELINE_INTEGRATION === "true";
if (enabled) loadLocalIntegrationEnv();

const hasProviders = Boolean(
  process.env.GROQ_API_KEY?.trim() && process.env.GEMINI_API_KEY?.trim(),
);
const integrationTest = enabled && hasProviders ? it : it.skip;
let mongo: MongoMemoryServer | undefined;

beforeAll(async () => {
  if (!enabled || !hasProviders) return;
  mongo = await MongoMemoryServer.create();
  await mongoose.connect(mongo.getUri());
});

beforeEach(async () => {
  if (!enabled || !hasProviders) return;
  await Promise.all([Assessment.deleteMany({}), User.deleteMany({})]);
});

afterAll(async () => {
  if (mongoose.connection.readyState) await mongoose.disconnect();
  if (mongo) await mongo.stop();
});

describe("real persisted patient assessment workflow (synthetic data only)", () => {
  integrationTest("processes and saves a schema-valid assessment", async () => {
    const patient = await User.create({
      googleSubject: "synthetic-assessment-integration",
      email: "synthetic-assessment-integration@example.test",
      name: "Synthetic Assessment Patient",
      role: "patient",
      onboardingStatus: "complete",
      status: "active",
      aiProcessingConsentVersion: AI_PROCESSING_CONSENT_VERSION,
      aiProcessingConsentAcceptedAt: new Date(),
    });
    const assessment = await Assessment.create({
      patientId: patient._id,
      symptoms: {
        primary: "Mild headache",
        additional: [],
        duration: "2 days",
        severity: 2,
        onset: "gradual",
      },
      inputLanguage: "English",
      preferredLanguage: "English",
      status: "pending",
    });

    await processPendingAssessment(assessment._id.toString());

    const saved = await Assessment.findById(assessment._id).lean();
    expect(saved?.status).toBe("completed");
    expect(reportSchema.safeParse(saved?.result).success).toBe(true);
    expect(saved?.agentRuns).toHaveLength(4);
    expect(saved?.agentRuns?.map((run) => run.stage)).toEqual([
      "lakshan",
      "suraksha",
      "shodh",
      "nidan",
    ]);
    for (const stage of ["lakshan", "suraksha", "nidan"] as const) {
      const run = saved?.agentRuns?.find((item) => item.stage === stage);
      expect(run).toMatchObject({
        provider: "groq",
        model: "openai/gpt-oss-120b",
        status: "completed",
      });
      expect(run?.latencyMs).toEqual(expect.any(Number));
      expect(run?.retryCount).toEqual(expect.any(Number));
      expect(run?.tokenUsage?.totalTokens).toEqual(expect.any(Number));
    }
    const shodh = saved?.agentRuns?.find((item) => item.stage === "shodh");
    if (saved?.result?.researchStatus === "available") {
      expect(shodh).toMatchObject({ provider: "groq", model: "openai/gpt-oss-120b", status: "completed" });
      expect(shodh?.tokenUsage?.totalTokens).toEqual(expect.any(Number));
    }
    expect(["available", "empty", "unavailable", "skipped"]).toContain(saved?.result?.researchStatus);
  }, 240_000);
});
