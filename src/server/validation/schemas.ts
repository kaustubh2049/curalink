import { z } from "zod";

export const patientRegistrationSchema = z
  .object({
    privacyNoticeVersion: z.string().trim().min(1).max(50),
  })
  .strict();

export const clinicianRegistrationSchema = z
  .object({
    privacyNoticeVersion: z.string().trim().min(1).max(50),
    displayName: z.string().trim().min(2).max(100),
    specialty: z.string().trim().min(2).max(100),
    licenseType: z.string().trim().min(2).max(50),
    licenseNumber: z.string().trim().min(2).max(100),
    licenseJurisdiction: z.string().trim().min(2).max(100),
  })
  .strict();
