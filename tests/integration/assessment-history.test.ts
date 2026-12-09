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
import { GET as getAssessment } from "@/app/api/v1/assessments/[assessmentId]/route";
import Assessment from "@/server/models/Assessment";
import AssessmentReview from "@/server/models/AssessmentReview";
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
            researchStatus: "available",
            researchSources: [{
              title: "Retrieved research source",
              authors: ["A. Author"],
              journal: "Example Journal",
              publicationDate: "2024",
              pmid: "123456",
              doi: null,
              url: "https://pubmed.ncbi.nlm.nih.gov/123456/",
              abstract: "Synthetic test abstract.",
              relevanceSummary: "General background only.",
            }],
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
  await Promise.all([Assessment.deleteMany({}), AssessmentReview.deleteMany({}), User.deleteMany({})]);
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

  it("marks only the patient's assessment with a non-empty clinician review", async () => {
    const patient = await createPatient("review-history@example.com");
    const clinician = await User.create({
      googleSubject: "google-review-clinician",
      email: "review-clinician@example.com",
      name: "Dr. Example",
      role: "clinician",
      onboardingStatus: "complete",
      status: "active",
    });
    const reviewed = await createAssessment(patient._id, "Reviewed symptom", new Date("2026-04-01T00:00:00.000Z"), "completed");
    const noReview = await createAssessment(patient._id, "Other symptom", new Date("2026-03-01T00:00:00.000Z"), "completed");
    await AssessmentReview.create({ assessmentId: reviewed._id, patientId: patient._id, clinicianId: clinician._id, notes: "Follow up with your clinician.", status: "completed" });
    await AssessmentReview.create({ assessmentId: noReview._id, patientId: patient._id, clinicianId: clinician._id, notes: "   ", status: "in_progress" });
    mocks.requireRole.mockResolvedValue(patient);

    const response = await getAssessmentHistory(new Request("http://localhost/api/v1/assessments"));
    const body = await response.json();

    expect(response.status).toBe(200);
    expect(body.data.find((item: { assessmentId: string }) => item.assessmentId === reviewed._id.toString()).hasClinicianReview).toBe(true);
    expect(body.data.find((item: { assessmentId: string }) => item.assessmentId === noReview._id.toString()).hasClinicianReview).toBe(false);
  });
});

describe("GET /api/v1/assessments/[assessmentId]", () => {
  it("returns a completed assessment with its persisted report", async () => {
    const patient = await createPatient("completed-report@example.com");
    const completedAt = new Date("2026-03-01T12:00:00.000Z");
    const assessment = await createAssessment(
      patient._id,
      "Test symptom",
      completedAt,
      "completed",
    );
    const clinician = await User.create({
      googleSubject: "google-report-clinician",
      email: "report-clinician@example.com",
      name: "Dr. Review",
      role: "clinician",
      onboardingStatus: "complete",
      status: "active",
    });
    await AssessmentReview.create({ assessmentId: assessment._id, patientId: patient._id, clinicianId: clinician._id, notes: "Please discuss this report at follow-up.", status: "completed", updatedAt: completedAt });
    mocks.requireRole.mockResolvedValue(patient);

    const response = await getAssessment(
      new Request(
        `http://localhost/api/v1/assessments/${assessment._id.toString()}`,
      ),
      { params: Promise.resolve({ assessmentId: assessment._id.toString() }) },
    );
    const body = await response.json();

    expect(response.status).toBe(200);
    expect(body.data.status).toBe("completed");
    expect(body.data.result).toMatchObject({
      summary: "Completed report",
      urgency: "routine",
      disclaimer: "For information only.",
      researchStatus: "available",
      researchSources: [expect.objectContaining({
        pmid: "123456",
        url: "https://pubmed.ncbi.nlm.nih.gov/123456/",
      })],
    });
    expect(body.data.clinicianReviews).toEqual([expect.objectContaining({
      clinicianName: "Dr. Review",
      notes: "Please discuss this report at follow-up.",
      status: "completed",
    })]);
  });
});
