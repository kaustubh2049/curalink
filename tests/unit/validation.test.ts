import { describe, expect, it } from "vitest";
import {
  clinicianProfileUpdateSchema,
  patientProfileUpdateSchema,
} from "@/server/validation/schemas";

describe("request schemas", () => {
  
it("accepts a partial patient profile update", () => {
  const result = patientProfileUpdateSchema.safeParse({
    medicalContext: {
      allergies: ["Peanuts"],
    },
  });

  expect(result.success).toBe(true);
});

it("rejects protected patient profile fields", () => {
  const result = patientProfileUpdateSchema.safeParse({
    role: "clinician",
  });

  expect(result.success).toBe(false);
});

it("rejects an empty patient profile update", () => {
  const result = patientProfileUpdateSchema.safeParse({});

  expect(result.success).toBe(false);
});

it("accepts a valid clinician profile update", () => {
  const result = clinicianProfileUpdateSchema.safeParse({
    displayName: "Dr Test",
    experienceYears: 5,
    bio: "Cardiology specialist",
    feeMinor: 80000,
    currency: "INR",
  });

  expect(result.success).toBe(true);
});

it("rejects clinician verification status modification", () => {
  const result = clinicianProfileUpdateSchema.safeParse({
    verificationStatus: "approved",
  });

  expect(result.success).toBe(false);
});

it("rejects an invalid clinician availability time", () => {
  const result = clinicianProfileUpdateSchema.safeParse({
    weeklyAvailability: [
      {
        weekday: 1,
        startTime: "25:00",
        endTime: "17:00",
        timezone: "Asia/Kolkata",
        slotDurationMinutes: 30,
      },
    ],
  });

  expect(result.success).toBe(false);
});

it("normalizes clinician currency to uppercase", () => {
  const result = clinicianProfileUpdateSchema.safeParse({
    currency: "inr",
  });

  expect(result.success).toBe(true);

  if (result.success) {
    expect(result.data.currency).toBe("INR");
  }
});
});
