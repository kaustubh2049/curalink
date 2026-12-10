import { beforeEach, describe, expect, it, vi } from "vitest";

const mocks = vi.hoisted(() => ({
  profileFindOne: vi.fn(),
  assessmentFind: vi.fn(),
  appointmentFind: vi.fn(),
  appointmentExists: vi.fn(),
  userFindOne: vi.fn(),
  recordFind: vi.fn(),
  clinicianFindOne: vi.fn(),
}));

vi.mock("@/server/models/PatientProfile", () => ({ default: { findOne: mocks.profileFindOne } }));
vi.mock("@/server/models/Assessment", () => ({ default: { find: mocks.assessmentFind } }));
vi.mock("@/server/models/Appointment", () => ({ default: { find: mocks.appointmentFind, findOne: mocks.appointmentFind, exists: mocks.appointmentExists } }));
vi.mock("@/server/models/User", () => ({ default: { findOne: mocks.userFindOne, distinct: vi.fn().mockResolvedValue([]) } }));
vi.mock("@/server/models/PatientRecord", () => ({ default: { find: mocks.recordFind } }));
vi.mock("@/server/models/ClinicianProfile", () => ({ default: { findOne: mocks.clinicianFindOne, find: vi.fn() } }));
vi.mock("@/server/portal/appointments", () => ({ assertAppointmentAvailability: vi.fn() }));

import { executePatientVoiceTool } from "@/server/vapi/patient-tools";
import type { IUser } from "@/server/models/User";

const patient = {
  _id: "507f1f77bcf86cd799439011",
  name: "Synthetic Patient",
  role: "patient",
  status: "active",
  aiProcessingConsentVersion: "v1",
  aiProcessingConsentAcceptedAt: new Date("2030-01-01T00:00:00.000Z"),
  aiProcessingConsentRevokedAt: undefined,
} as unknown as Pick<IUser, "_id" | "name" | "role" | "status" | "aiProcessingConsentVersion" | "aiProcessingConsentAcceptedAt" | "aiProcessingConsentRevokedAt">;

beforeEach(() => vi.clearAllMocks());

describe("patient Vapi tools", () => {
  it("scopes assessment history to the authenticated patient and returns summaries only", async () => {
    const lean = vi.fn().mockResolvedValue([]);
    const limit = vi.fn(() => ({ lean }));
    const sort = vi.fn(() => ({ limit }));
    const find = vi.fn(() => ({ select: vi.fn(() => ({ sort })) }));
    mocks.assessmentFind.mockImplementation(find);

    await executePatientVoiceTool("get_assessment_history", {}, { patient });

    expect(find).toHaveBeenCalledWith({ patientId: patient._id });
    expect(mocks.assessmentFind.mock.results[0]?.value.select).toHaveBeenCalledWith(expect.stringContaining("symptoms.primary"));
  });

  it("rejects unexpected arguments instead of trusting arbitrary patient identifiers", async () => {
    await expect(executePatientVoiceTool("get_patient_profile", { patientId: "another-user" }, { patient })).rejects.toThrow();
    expect(mocks.profileFindOne).not.toHaveBeenCalled();
  });

  it("requires current assessment consent before preparing a submission", async () => {
    const noConsent = { ...patient, aiProcessingConsentAcceptedAt: undefined } as typeof patient;
    const result = await executePatientVoiceTool("start_assessment", {
      symptoms: { primary: "headache", additional: [], duration: "today", severity: 3, onset: "gradual" },
      inputLanguage: "English", preferredLanguage: "English",
    }, { patient: noConsent });
    expect(result).toMatchObject({ ready: false });
  });

  it("validates appointment booking draft with the existing availability and conflict checks", async () => {
    mocks.clinicianFindOne.mockResolvedValue({ displayName: "Dr. Synthetic", weeklyAvailability: [] });
    mocks.userFindOne.mockReturnValue({ select: vi.fn().mockResolvedValue({ _id: "507f1f77bcf86cd799439012" }) });
    mocks.appointmentExists.mockResolvedValue(false);
    const submission = {
      clinicianId: "507f1f77bcf86cd799439012", type: "online",
      startAt: "2030-12-02T04:00:00.000Z", endAt: "2030-12-02T04:30:00.000Z",
      timezone: "Asia/Kolkata", reason: "Follow up about headaches",
    };

    const result = await executePatientVoiceTool("prepare_appointment_booking", submission, { patient });

    expect(result).toMatchObject({ ready: true, status: "awaiting_patient_confirmation", booking: { clinicianName: "Dr. Synthetic" } });
    expect(mocks.appointmentExists).toHaveBeenCalledWith(expect.objectContaining({ clinicianId: submission.clinicianId }));
  });
});
