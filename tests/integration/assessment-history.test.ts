import {
  afterAll,
  afterEach,
  beforeAll,
  beforeEach,
  describe,
  expect,
  it,
  vi,
} from "vitest";
import mongoose from "mongoose";
import { MongoMemoryServer } from "mongodb-memory-server";

const mocks = vi.hoisted(() => ({
  requireRole: vi.fn(),
  connectDB: vi.fn(),
}));

vi.mock("@/server/auth/guards", () => ({
  requireRole: mocks.requireRole,
}));

vi.mock("@/server/db/mongodb", () => ({
  default: mocks.connectDB,
}));

import { GET as getAssessmentHistory } from "@/app/api/v1/assessments/route";
import Assessment from "@/server/models/Assessment";
import User from "@/server/models/User";

let mongo: MongoMemoryServer;

async function createPatient(email: string) {
  return User.create({
    googleSubject: `google-${email}`,
    email,
    name: "Test Patient",
    role: "patient",
    onboardingStatus: "complete",
    status: "active",
  });
}

async function createAssessment(
  patientId: mongoose.Types.ObjectId,
  primary: string,
  createdAt: Date,
  status: "pending" | "completed",
) {
  return Assessment.create({
    patientId,
    symptoms: {
      primary,
      additional: [],
      duration: "1 day",
      severity: 4,
      onset: "gradual",
    },
    inputLanguage: "English",
    preferredLanguage: "English",
    status,
    ...(status === "completed"
      ? {
          result: {
            summary: "Completed report",
            possibleExplanations: [],
            urgency: "routine",
            urgencyReason: "No urgent signs reported.",
            warningSigns: [],
            recommendations: [],
            disclaimer: "For information only.",
          },
        }
      : {}),
    createdAt,
    updatedAt: createdAt,
  });
}

beforeAll(async () => {
  mongo = await MongoMemoryServer.create();
  await mongoose.connect(mongo.getUri());
  await User.createIndexes();
  await Assessment.createIndexes();
});

beforeEach(() => {
  mocks.connectDB.mockResolvedValue(undefined);
});

afterEach(async () => {
  mocks.requireRole.mockReset();
  mocks.connectDB.mockReset();
  await Promise.all([Assessment.deleteMany({}), User.deleteMany({})]);
});

afterAll(async () => {
  await mongoose.disconnect();
  await mongo.stop();
});

describe("GET /api/v1/assessments", () => {
  it("returns all and only the signed-in patient's assessments, newest first", async () => {
    const patient = await createPatient("history@example.com");
    const otherPatient = await createPatient("other-history@example.com");
    const olderDate = new Date("2026-01-01T00:00:00.000Z");
    const newerDate = new Date("2026-02-01T00:00:00.000Z");

    await createAssessment(
      patient._id,
      "Older symptom",
      olderDate,
      "completed",
    );
    await createAssessment(
      patient._id,
      "Newer symptom",
      newerDate,
      "pending",
    );
    await createAssessment(
      otherPatient._id,
      "Another patient's symptom",
      new Date("2026-03-01T00:00:00.000Z"),
      "completed",
    );
    mocks.requireRole.mockResolvedValue(patient);

    const response = await getAssessmentHistory(
      new Request("http://localhost/api/v1/assessments"),
    );
    const body = await response.json();

    expect(response.status).toBe(200);
    expect(body.data).toHaveLength(2);
    expect(
      body.data.map((item: { primarySymptom: string }) => item.primarySymptom),
    ).toEqual(["Newer symptom", "Older symptom"]);
    expect(body.data[1]).toMatchObject({
      status: "completed",
      urgency: "routine",
      severity: 4,
      createdAt: olderDate.toISOString(),
    });
    expect(body.data[0]).toMatchObject({
      status: "pending",
      urgency: null,
    });
    expect(body.data[0]).not.toHaveProperty("result");
  });

  it("returns an empty list when the patient has no assessments", async () => {
    const patient = await createPatient("empty-history@example.com");
    mocks.requireRole.mockResolvedValue(patient);

    const response = await getAssessmentHistory(
      new Request("http://localhost/api/v1/assessments"),
    );

    expect(response.status).toBe(200);
    expect((await response.json()).data).toEqual([]);
  });
});
