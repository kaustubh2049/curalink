import { afterEach, describe, expect, it } from "vitest";
import { assertAppointmentAvailability, getScheduledStarts } from "@/server/portal/appointments";
import { appointmentCreateSchema, verificationDecisionSchema, notificationReadSchema } from "@/server/portal/validation";

const previous = new Map<string, string | undefined>();
const availabilityProfile = {
  consultationTypes: ["online", "offline"],
  weeklyAvailability: [{ weekday: 1, startTime: "09:00", endTime: "17:00", timezone: "Asia/Kolkata", slotDurationMinutes: 30 }],
} as never;

describe("portal workflow validation", () => {
  afterEach(() => {
    for (const [key, value] of previous) {
      if (value === undefined) delete process.env[key];
      else process.env[key] = value;
    }
    previous.clear();
  });

  it("requires a future appointment and valid duration fields", () => {
    const input = {
      clinicianId: "507f1f77bcf86cd799439011", type: "online",
      startAt: "2030-12-02T04:00:00.000Z", endAt: "2030-12-02T04:30:00.000Z",
      timezone: "Asia/Kolkata", reason: "Follow up about headaches",
    } as const;
    const valid = appointmentCreateSchema.safeParse(input);
    expect(valid.success).toBe(true);
    expect(appointmentCreateSchema.safeParse({ ...input, endAt: "2020-01-01T00:00:00.000Z" }).success).toBe(false);
  });

  it("rejects unavailable times and consultation types", () => {
    expect(() => assertAppointmentAvailability(availabilityProfile, {
      type: "online", startAt: new Date("2030-12-02T04:00:00Z"), endAt: new Date("2030-12-02T04:30:00Z"), timezone: "Asia/Kolkata",
    })).not.toThrow();
    expect(() => assertAppointmentAvailability(availabilityProfile, {
      type: "online", startAt: new Date("2030-12-02T12:00:00Z"), endAt: new Date("2030-12-02T12:30:00Z"), timezone: "Asia/Kolkata",
    })).toThrow(/outside the clinician's published availability/);
    expect(() => assertAppointmentAvailability(availabilityProfile, {
      type: "online", startAt: new Date("2030-12-03T04:00:00Z"), endAt: new Date("2030-12-03T04:30:00Z"), timezone: "Asia/Kolkata",
    })).toThrow(/outside the clinician's published availability/);
  });

  it("generates appointment choices in the clinician time zone for the published weekday", () => {
    const profile = { weeklyAvailability: [{ weekday: 1, startTime: "09:00", endTime: "10:00", timezone: "Asia/Kolkata", slotDurationMinutes: 30 }] } as never;
    const slots = getScheduledStarts(profile, "2030-12-02", new Date("2030-12-01T00:00:00Z"));
    expect(slots.map((slot) => slot.startAt.toISOString())).toEqual(["2030-12-02T03:30:00.000Z", "2030-12-02T04:00:00.000Z"]);
    expect(getScheduledStarts(profile, "2030-12-03", new Date("2030-12-01T00:00:00Z"))).toEqual([]);
  });

  it("requires a rejection reason and strictly validates notification actions", () => {
    expect(verificationDecisionSchema.safeParse({ decision: "rejected" }).success).toBe(false);
    expect(verificationDecisionSchema.safeParse({ decision: "rejected", reason: "Registration not found" }).success).toBe(true);
    expect(notificationReadSchema.safeParse({ all: true }).success).toBe(true);
    expect(notificationReadSchema.safeParse({ id: "507f1f77bcf86cd799439011" }).success).toBe(true);
    expect(notificationReadSchema.safeParse({ all: true, id: "507f1f77bcf86cd799439011" }).success).toBe(false);
  });
});

