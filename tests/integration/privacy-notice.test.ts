import { afterEach, describe, expect, it, vi } from "vitest";

const mocks = vi.hoisted(() => ({
  requireUser: vi.fn(),
  connectDB: vi.fn(),
}));

vi.mock("@/server/auth/guards", () => ({
  requireUser: mocks.requireUser,
}));

vi.mock("@/server/db/mongodb", () => ({
  default: mocks.connectDB,
}));

import { POST as registerPatient } from "@/app/api/v1/registration/patient/route";
import { POST as registerClinician } from "@/app/api/v1/registration/clinician/route";
import { GET as getPrivacyNotice } from "@/app/api/v1/privacy-notice/route";
import { requireConfiguredPrivacyNotice } from "@/server/privacy-notice";
import { AppError } from "@/server/errors";
import { PRIVACY_NOTICE_UNAVAILABLE_MESSAGE } from "@/lib/privacy-notice";

function request(path: string, body: unknown) {
  return new Request(`http://localhost${path}`, {
    method: "POST",
    headers: { "Content-Type": "application/json" },
    body: JSON.stringify(body),
  });
}

describe("privacy notice registration gate", () => {
  afterEach(() => {
    vi.unstubAllEnvs();
    vi.resetAllMocks();
  });

  it("blocks patient registration when no approved notice is configured", async () => {
    vi.stubEnv("CURALINK_PRIVACY_NOTICE_VERSION", "");
    vi.stubEnv("CURALINK_PRIVACY_NOTICE_TEXT", "");
    mocks.requireUser.mockResolvedValue({
      _id: "user-1",
      role: "unassigned",
      status: "active",
    });

    const response = await registerPatient(
      request("/api/v1/registration/patient", {
        privacyNoticeVersion: "unconfigured-test",
      }),
    );
    const body = await response.json();

    expect(response.status).toBe(503);
    expect(body.message).toBe(PRIVACY_NOTICE_UNAVAILABLE_MESSAGE);
    expect(mocks.connectDB).not.toHaveBeenCalled();
  });

  it("blocks clinician registration when no approved notice is configured", async () => {
    vi.stubEnv("CURALINK_PRIVACY_NOTICE_VERSION", "");
    vi.stubEnv("CURALINK_PRIVACY_NOTICE_TEXT", "");
    mocks.requireUser.mockResolvedValue({
      _id: "user-2",
      role: "unassigned",
      status: "active",
    });

    const response = await registerClinician(
      request("/api/v1/registration/clinician", {
        displayName: "Dr Test",
        specialty: "General Medicine",
        licenseType: "Medical License",
        licenseNumber: "MED12345",
        licenseJurisdiction: "Maharashtra",
        privacyNoticeVersion: "unconfigured-test",
      }),
    );
    const body = await response.json();

    expect(response.status).toBe(503);
    expect(body.message).toBe(PRIVACY_NOTICE_UNAVAILABLE_MESSAGE);
    expect(mocks.connectDB).not.toHaveBeenCalled();
  });

  it("requires both a version and notice text", () => {
    vi.stubEnv("CURALINK_PRIVACY_NOTICE_VERSION", "approved-v1");
    vi.stubEnv("CURALINK_PRIVACY_NOTICE_TEXT", "  ");

    expect(() => requireConfiguredPrivacyNotice()).toThrow(AppError);
  });

  it("serves the configured notice without substituting content", async () => {
    vi.stubEnv("CURALINK_PRIVACY_NOTICE_VERSION", "test-only-v1");
    vi.stubEnv("CURALINK_PRIVACY_NOTICE_TEXT", "test fixture content");

    const response = await getPrivacyNotice(
      new Request("http://localhost/api/v1/privacy-notice"),
    );
    const body = await response.json();

    expect(response.status).toBe(200);
    expect(body.data).toEqual({
      version: "test-only-v1",
      text: "test fixture content",
    });
  });

  it("does not serve a notice when no approved configuration exists", async () => {
    vi.stubEnv("CURALINK_PRIVACY_NOTICE_VERSION", "");
    vi.stubEnv("CURALINK_PRIVACY_NOTICE_TEXT", "");

    const response = await getPrivacyNotice(
      new Request("http://localhost/api/v1/privacy-notice"),
    );
    const body = await response.json();

    expect(response.status).toBe(503);
    expect(body.message).toBe(PRIVACY_NOTICE_UNAVAILABLE_MESSAGE);
  });

  it("rejects registration with a version other than the configured one", async () => {
    vi.stubEnv("CURALINK_PRIVACY_NOTICE_VERSION", "approved-v1");
    vi.stubEnv("CURALINK_PRIVACY_NOTICE_TEXT", "test fixture content");
    mocks.requireUser.mockResolvedValue({
      _id: "user-3",
      role: "unassigned",
      status: "active",
    });

    const response = await registerPatient(
      request("/api/v1/registration/patient", {
        privacyNoticeVersion: "test-only-v1",
      }),
    );
    const body = await response.json();

    expect(response.status).toBe(422);
    expect(body.message).toBe(
      "Privacy notice version does not match the configured notice.",
    );
    expect(mocks.connectDB).not.toHaveBeenCalled();
  });
});
