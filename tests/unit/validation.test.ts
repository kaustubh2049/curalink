import { describe, expect, it } from "vitest";
import {
  clinicianRegistrationSchema,
  patientRegistrationSchema,
} from "@/server/validation/schemas";

describe("request schemas", () => {
  it("rejects unknown patient mutation fields", () => {
    const result = patientRegistrationSchema.safeParse({
      privacyNoticeVersion: "v1",
      role: "clinician",
    });
    expect(result.success).toBe(false);
  });

  it("validates clinician registration fields", () => {
    const result = clinicianRegistrationSchema.safeParse({
      privacyNoticeVersion: "v1",
      displayName: "Dr Test",
      specialty: "Cardiology",
      licenseType: "MBBS",
      licenseNumber: "TEST-123",
      licenseJurisdiction: "Test Council",
    });
    expect(result.success).toBe(true);
  });
});
