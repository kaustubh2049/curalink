import { beforeEach, describe, expect, it, vi } from "vitest";

const mocks = vi.hoisted(() => ({
  requireApprovedClinician: vi.fn(),
  connectDB: vi.fn(),
  shareSelect: vi.fn(),
  appointmentExists: vi.fn(),
  previousReviewLean: vi.fn(),
  updateReview: vi.fn(),
  notificationCreate: vi.fn(),
}));

vi.mock("@/server/auth/guards", () => ({ requireApprovedClinician: mocks.requireApprovedClinician }));
vi.mock("@/server/db/mongodb", () => ({ default: mocks.connectDB }));
vi.mock("@/server/models/AssessmentShare", () => ({ default: { findOne: vi.fn(() => ({ select: mocks.shareSelect })) } }));
vi.mock("@/server/models/Appointment", () => ({ default: { exists: mocks.appointmentExists } }));
vi.mock("@/server/models/AssessmentReview", () => ({ default: {
  findOne: vi.fn(() => ({ select: vi.fn(() => ({ lean: mocks.previousReviewLean })) })),
  findOneAndUpdate: mocks.updateReview,
} }));
vi.mock("@/server/models/Notification", () => ({ default: { create: mocks.notificationCreate } }));

import { PATCH as saveClinicalReview } from "@/app/api/v1/clinician/assessments/[assessmentId]/route";

const assessmentId = "507f1f77bcf86cd799439011";

async function submitReview(notes: string, status: "in_progress" | "completed" = "completed") {
  return saveClinicalReview(
    new Request(`http://localhost/api/v1/clinician/assessments/${assessmentId}`, {
      method: "PATCH",
      headers: { "content-type": "application/json" },
      body: JSON.stringify({ notes, status }),
    }),
    { params: Promise.resolve({ assessmentId }) },
  );
}

beforeEach(() => {
  vi.clearAllMocks();
  mocks.connectDB.mockResolvedValue(undefined);
  mocks.requireApprovedClinician.mockResolvedValue({ _id: "507f191e810c19729de860ea" });
  mocks.shareSelect.mockResolvedValue({ patientId: "507f1f77bcf86cd799439012" });
  mocks.appointmentExists.mockResolvedValue({ _id: "appointment" });
  mocks.previousReviewLean.mockResolvedValue(null);
  mocks.updateReview.mockImplementation(async (_filter, update) => ({
    notes: update.$set.notes,
    status: update.$set.status,
    updatedAt: new Date("2026-12-10T12:00:00.000Z"),
  }));
  mocks.notificationCreate.mockResolvedValue({});
});

describe("clinical review patient notifications", () => {
  it("notifies the patient when a clinician saves a non-empty review", async () => {
    const response = await submitReview("Please arrange a follow-up visit.");

    expect(response.status).toBe(200);
    expect(mocks.notificationCreate).toHaveBeenCalledWith(expect.objectContaining({
      recipientId: "507f1f77bcf86cd799439012",
      kind: "assessment",
      title: "Your clinician added a review",
      href: `/assessments/${assessmentId}`,
      detail: expect.not.stringContaining("follow-up visit"),
    }));
  });

  it("does not notify when no note was written or an unchanged note is saved", async () => {
    mocks.previousReviewLean.mockResolvedValue({ notes: "Same note" });
    expect((await submitReview("   ")).status).toBe(200);
    expect((await submitReview("Same note")).status).toBe(200);
    expect(mocks.notificationCreate).not.toHaveBeenCalled();
  });

  it("keeps the saved review successful if notification delivery fails", async () => {
    mocks.notificationCreate.mockRejectedValue(new Error("notification storage unavailable"));

    const response = await submitReview("Please book a follow-up.");

    expect(response.status).toBe(200);
    expect((await response.json()).data.notes).toBe("Please book a follow-up.");
  });
});
