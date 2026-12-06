import { z } from "zod";

import { assessmentLanguageSchema } from "@/server/assessments/agents/contracts";

const medicalContextUpdateSchema = z
  .object({
    conditions: z.array(z.string().trim().min(1).max(200)).max(50).optional(),
    medications: z.array(z.string().trim().min(1).max(200)).max(50).optional(),
    allergies: z.array(z.string().trim().min(1).max(200)).max(50).optional(),
    surgeries: z.array(z.string().trim().min(1).max(200)).max(50).optional(),
    familyHistory: z
      .array(z.string().trim().min(1).max(200))
      .max(50)
      .optional(),
  })
  .strict()
  .refine((data) => Object.keys(data).length > 0, {
    message: "Provide at least one medical context field.",
  });

export const patientProfileUpdateSchema = z
  .object({
    locale: z.string().trim().min(2).max(20).optional(),
    region: z.string().trim().max(100).optional(),
    medicalContext: medicalContextUpdateSchema.optional(),
  })
  .strict()
  .refine((data) => Object.keys(data).length > 0, {
    message: "Provide at least one field to update.",
  });

const weeklyAvailabilitySchema = z
  .object({
    weekday: z.number().int().min(0).max(6),
    startTime: z.string().regex(/^([01]\d|2[0-3]):[0-5]\d$/),
    endTime: z.string().regex(/^([01]\d|2[0-3]):[0-5]\d$/),
    timezone: z.string().trim().min(1).max(64).refine((value) => {
      try { new Intl.DateTimeFormat("en-US", { timeZone: value }); return true; }
      catch { return false; }
    }, { message: "Use a valid IANA time zone." }),
    slotDurationMinutes: z.number().int().min(1).max(240),
    effectiveFrom: z.string().datetime().optional(),
    effectiveUntil: z.string().datetime().optional(),
  })
  .strict()
  .refine((data) => data.startTime < data.endTime, {
    message: "End time must be later than start time.",
    path: ["endTime"],
  });

export const clinicianProfileUpdateSchema = z
  .object({
    displayName: z.string().trim().min(2).max(100).optional(),
    qualification: z.string().trim().min(2).max(200).optional(),
    specialty: z.string().trim().min(2).max(100).optional(),
    clinicName: z.string().trim().max(200).optional(),
    clinicAddress: z.string().trim().max(500).optional(),
    contactPhone: z.string().trim().max(40).optional(),
    consultationTypes: z.array(z.enum(["online", "offline"])).min(1).max(2).optional(),
    experienceYears: z.number().int().min(0).max(80).optional(),
    bio: z.string().trim().max(2000).optional(),
    feeMinor: z.number().int().min(0).optional(),
    currency: z
      .string()
      .trim()
      .length(3)
      .transform((value) => value.toUpperCase())
      .optional(),
    weeklyAvailability: z.array(weeklyAvailabilitySchema).max(14).optional(),
  })
  .strict()
  .refine((data) => Object.keys(data).length > 0, {
    message: "Provide at least one field to update.",
  });

export const symptomAssessmentCreateSchema = z
  .object({
    symptoms: z
      .object({
        primary: z.string().trim().min(2).max(200),
        additional: z
          .array(z.string().trim().min(1).max(200))
          .max(20)
          .default([]),
        duration: z.string().trim().min(1).max(100),
        severity: z.number().int().min(1).max(10),
        onset: z.enum(["sudden", "gradual", "unknown"]),
        bodyLocation: z.string().trim().max(100).optional(),
        notes: z.string().trim().max(2000).optional(),
      })
      .strict(),

    inputLanguage: assessmentLanguageSchema,
    preferredLanguage: assessmentLanguageSchema,
  })
  .strict();
export const aiProcessingConsentSchema = z.discriminatedUnion("accepted", [
  z
    .object({
      accepted: z.literal(true),
      version: z.string().trim().min(1).max(30),
    })
    .strict(),

  z
    .object({
      accepted: z.literal(false),
    })
    .strict(),
]);
