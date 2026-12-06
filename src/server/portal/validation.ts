import { z } from "zod";

const objectId = z.string().regex(/^[a-f\d]{24}$/i);
const date = z.string().datetime().transform((value) => new Date(value));
export const appointmentCreateSchema = z.object({
  clinicianId: objectId,
  type: z.enum(["online", "offline"]),
  startAt: date,
  endAt: date,
  timezone: z.string().trim().min(1).max(64),
  reason: z.string().trim().min(3).max(2000),
}).strict().refine((v) => v.endAt > v.startAt && v.startAt > new Date(), { message: "Choose a future time range." });

export const appointmentDecisionSchema = z.discriminatedUnion("action", [
  z.object({ action: z.literal("accept") }).strict(),
  z.object({ action: z.literal("accept_reschedule") }).strict(),
  z.object({ action: z.literal("cancel") }).strict(),
  z.object({ action: z.literal("reject"), reason: z.string().trim().max(1000).optional() }).strict(),
  z.object({ action: z.literal("propose"), startAt: date, endAt: date }).strict(),
  z.object({ action: z.literal("complete") }).strict(),
]);
export const rescheduleSchema = z.object({ startAt: date, endAt: date }).strict();
export const messageCreateSchema = z.object({ content: z.string().trim().min(1).max(8000) }).strict();
export const conversationCreateSchema = z.object({ appointmentId: objectId }).strict();
export const notificationReadSchema = z.union([
  z.object({ all: z.literal(true) }).strict(),
  z.object({ all: z.literal(false).optional(), id: objectId }).strict(),
]);
export const assessmentShareSchema = z.object({ clinicianId: objectId }).strict();
export const assessmentReviewSchema = z.object({ notes: z.string().trim().max(5000), status: z.enum(["in_progress", "completed"]) }).strict();
export const verificationDecisionSchema = z.object({
  decision: z.enum(["approved", "rejected", "suspended"]),
  registryChecked: z.string().trim().min(2).max(200).optional(),
  reason: z.string().trim().max(1000).optional(),
  credentialExpiresAt: date.optional(),
}).strict().refine((v) => v.decision !== "rejected" || Boolean(v.reason), { message: "A rejection reason is required.", path: ["reason"] });

export const clinicianApplicationSchema = z.object({
  displayName: z.string().trim().min(2).max(100),
  qualification: z.string().trim().min(2).max(200),
  specialty: z.string().trim().min(2).max(100),
  licenseType: z.string().trim().min(2).max(100),
  licenseNumber: z.string().trim().min(2).max(100),
  licenseJurisdiction: z.string().trim().min(2).max(100),
  experienceYears: z.number().int().min(0).max(80).optional(),
  clinicName: z.string().trim().max(200).optional(),
  clinicAddress: z.string().trim().max(500).optional(),
  contactPhone: z.string().trim().max(40).optional(),
}).strict();
