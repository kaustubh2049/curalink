import { z } from "zod";

export const MAX_MEDICINE_IMAGE_BYTES = 8 * 1024 * 1024;

const textListSchema = z
  .array(z.string().trim().min(1).max(500))
  .max(12);
const optionalTextSchema = z.string().trim().min(1).max(1000).nullable();

export const medicineAnalysisSchema = z
  .object({
    identification: z
      .object({
        medicineName: optionalTextSchema,
        brandName: optionalTextSchema,
        genericName: optionalTextSchema,
        activeIngredients: textListSchema,
        strength: optionalTextSchema,
        formulation: optionalTextSchema,
        confidence: z.enum(["high", "medium", "low"]),
        identifiedInformation: textListSchema,
        uncertainInformation: textListSchema,
        uncertainties: textListSchema,
      })
      .strict(),
    uses: textListSchema,
    dosageInformation: z
      .object({
        labelInstructions: optionalTextSchema,
        generalReference: z.null(),
        foodTiming: optionalTextSchema,
        timingAndFrequency: optionalTextSchema,
        notes: textListSchema,
      })
      .strict(),
    sideEffects: z
      .object({
        common: textListSchema,
        serious: textListSchema,
      })
      .strict(),
    precautions: textListSchema,
    interactions: textListSchema,
    storageInstructions: textListSchema,
    medicalWarnings: textListSchema,
    identificationSuccessful: z.boolean(),
    disclaimer: z.string().trim().min(1).max(1000),
  })
  .strict();

export type MedicineAnalysis = z.infer<typeof medicineAnalysisSchema>;

export function acquireMedicineAnalysisSubmission(lock: {
  current: boolean;
}): boolean {
  if (lock.current) return false;
  lock.current = true;
  return true;
}

export const medicineAnalysisJsonSchema = {
  additionalProperties: false,
  type: "object",
  properties: {
    identification: {
      additionalProperties: false,
      type: "object",
      properties: {
        medicineName: { anyOf: [{ type: "string" }, { type: "null" }] },
        brandName: { anyOf: [{ type: "string" }, { type: "null" }] },
        genericName: { anyOf: [{ type: "string" }, { type: "null" }] },
        activeIngredients: { type: "array", items: { type: "string" } },
        strength: { anyOf: [{ type: "string" }, { type: "null" }] },
        formulation: { anyOf: [{ type: "string" }, { type: "null" }] },
        confidence: { type: "string", enum: ["high", "medium", "low"] },
        identifiedInformation: { type: "array", items: { type: "string" } },
        uncertainInformation: { type: "array", items: { type: "string" } },
        uncertainties: { type: "array", items: { type: "string" } },
      },
      required: [
        "medicineName",
        "brandName",
        "genericName",
        "activeIngredients",
        "strength",
        "formulation",
        "confidence",
        "identifiedInformation",
        "uncertainInformation",
        "uncertainties",
      ],
    },
    uses: { type: "array", items: { type: "string" } },
    dosageInformation: {
      additionalProperties: false,
      type: "object",
      properties: {
        labelInstructions: { anyOf: [{ type: "string" }, { type: "null" }] },
        generalReference: { type: "null" },
        foodTiming: { anyOf: [{ type: "string" }, { type: "null" }] },
        timingAndFrequency: { anyOf: [{ type: "string" }, { type: "null" }] },
        notes: { type: "array", items: { type: "string" } },
      },
      required: [
        "labelInstructions",
        "generalReference",
        "foodTiming",
        "timingAndFrequency",
        "notes",
      ],
    },
    sideEffects: {
      additionalProperties: false,
      type: "object",
      properties: {
        common: { type: "array", items: { type: "string" } },
        serious: { type: "array", items: { type: "string" } },
      },
      required: ["common", "serious"],
    },
    precautions: { type: "array", items: { type: "string" } },
    interactions: { type: "array", items: { type: "string" } },
    storageInstructions: { type: "array", items: { type: "string" } },
    medicalWarnings: { type: "array", items: { type: "string" } },
    identificationSuccessful: { type: "boolean" },
    disclaimer: { type: "string" },
  },
  required: [
    "identification",
    "uses",
    "dosageInformation",
    "sideEffects",
    "precautions",
    "interactions",
    "storageInstructions",
    "medicalWarnings",
    "identificationSuccessful",
    "disclaimer",
  ],
} as const;
