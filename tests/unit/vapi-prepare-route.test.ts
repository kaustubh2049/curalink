import { beforeEach, describe, expect, it, vi } from "vitest";

const mocks = vi.hoisted(() => ({
  requireRole: vi.fn(),
  connectDB: vi.fn(),
  getVapiEnvironment: vi.fn(),
  executePatientVoiceTool: vi.fn(),
}));

vi.mock("@/server/auth/guards", () => ({ requireRole: mocks.requireRole }));
vi.mock("@/server/db/mongodb", () => ({ default: mocks.connectDB }));
vi.mock("@/server/validation/env", () => ({ getVapiEnvironment: mocks.getVapiEnvironment }));
vi.mock("@/server/vapi/patient-tools", () => ({ executePatientVoiceTool: mocks.executePatientVoiceTool }));

import { POST } from "@/app/api/v1/vapi/prepare/route";

beforeEach(() => {
  vi.clearAllMocks();
  mocks.getVapiEnvironment.mockReturnValue({ VAPI_DATA_PROCESSING_APPROVED: "true" });
  mocks.requireRole.mockResolvedValue({ _id: "patient-from-nextauth", role: "patient" });
  mocks.connectDB.mockResolvedValue(undefined);
  mocks.executePatientVoiceTool.mockResolvedValue({ ready: true, status: "awaiting_patient_confirmation" });
});

describe("same-origin patient voice preparation endpoint", () => {
  it("rejects a cross-origin call before invoking patient services", async () => {
    const response = await POST(new Request("https://app.example/api/v1/vapi/prepare", {
      method: "POST", headers: { origin: "https://attacker.example", "content-type": "application/json" },
      body: JSON.stringify({ toolName: "start_assessment", arguments: {} }),
    }));
    expect(response.status).toBe(403);
    expect(mocks.requireRole).not.toHaveBeenCalled();
  });

  it("binds a prepared action to the NextAuth patient and never persists it", async () => {
    const response = await POST(new Request("https://app.example/api/v1/vapi/prepare", {
      method: "POST", headers: { origin: "https://app.example", "content-type": "application/json" },
      body: JSON.stringify({ toolName: "start_assessment", arguments: { patientId: "attacker-controlled" } }),
    }));
    expect(response.status).toBe(200);
    expect(mocks.requireRole).toHaveBeenCalledWith(["patient"]);
    expect(mocks.executePatientVoiceTool).toHaveBeenCalledWith("start_assessment", { patientId: "attacker-controlled" }, { patient: expect.objectContaining({ _id: "patient-from-nextauth" }) });
    expect(mocks.executePatientVoiceTool).toHaveBeenCalledTimes(1);
  });

  it("keeps the preparation endpoint disabled before privacy approval", async () => {
    mocks.getVapiEnvironment.mockReturnValue({ VAPI_DATA_PROCESSING_APPROVED: "false" });
    const response = await POST(new Request("https://app.example/api/v1/vapi/prepare", {
      method: "POST", headers: { origin: "https://app.example", "content-type": "application/json" },
      body: JSON.stringify({ toolName: "prepare_appointment_action", arguments: {} }),
    }));
    expect(response.status).toBe(403);
    expect(mocks.executePatientVoiceTool).not.toHaveBeenCalled();
  });
});
