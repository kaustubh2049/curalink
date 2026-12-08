import { z } from "zod";

export const assessmentLanguageSchema = z.enum([
  "Bengali",
  "English",
  "Gujarati",
  "Hindi",
  "Kannada",
  "Malayalam",
  "Marathi",
  "Punjabi",
  "Tamil",
  "Telugu",
  "Urdu",
]);

export const symptomPayloadSchema = z
  .object({
    primary: z.string().min(2).max(200),
    additional: z.array(z.string().min(1).max(200)).max(20),
    duration: z.string().min(1).max(100),
    severity: z.number().int().min(1).max(10),
    onset: z.enum(["sudden", "gradual", "unknown"]),
    bodyLocation: z.string().max(100).optional(),
    notes: z.string().max(2000).optional(),
  })
  .strict();

export const medicalContextSchema = z
  .object({
    conditions: z.array(z.string().max(200)).max(10).default([]),
    medications: z.array(z.string().max(200)).max(10).default([]),
    allergies: z.array(z.string().max(200)).max(10).default([]),
    surgeries: z.array(z.string().max(200)).max(10).default([]),
    familyHistory: z.array(z.string().max(200)).max(10).default([]),
  })
  .strict();

export const bhashaOutputSchema = z
  .object({
    originalSymptomText: z.string().max(10_000),
    declaredLanguage: assessmentLanguageSchema,
    detectedLanguage: z.string().max(40).nullable(),
    normalizedSymptomDescription: z.string().max(3000),
    interpretations: z
      .array(
        z
          .object({
            originalPhrase: z.string().min(1).max(500),
            normalizedMeaning: z.string().min(1).max(500),
            certainty: z.enum(["clear", "ambiguous"]),
          })
          .strict(),
      )
      .max(30),
    translationUncertainty: z.enum(["none", "some", "high"]),
    ambiguousExpressions: z.array(z.string().min(1).max(300)).max(15),
    clarificationRequired: z.boolean(),
    clarificationQuestions: z.array(z.string().min(1).max(300)).max(10),
  })
  .strict();

export const lakshanOutputSchema = z
  .object({
    researchSearchTerms: z.array(z.string().min(1).max(100)).max(10),
    structuredSymptoms: z
      .array(
        z
          .object({
            symptom: z.string().min(1).max(300),
            bodyLocation: z.string().max(200).nullable(),
            associatedSymptoms: z.array(z.string().min(1).max(200)).max(20),
            negativeSymptoms: z.array(z.string().min(1).max(200)).max(20),
            evidence: z.string().min(1).max(500),
          })
          .strict(),
      )
      .max(30),
    reportedDuration: z.string().max(100),
    reportedSeverity: z.number().int().min(1).max(10),
    onset: z.enum(["sudden", "gradual", "unknown"]),
    relevantMedicalHistory: z.array(z.string().min(1).max(200)).max(20),
    relevantMedications: z.array(z.string().min(1).max(200)).max(20),
    relevantAllergies: z.array(z.string().min(1).max(200)).max(20),
    missingInformation: z.array(z.string().min(1).max(300)).max(15),
    reportedVersusInferred: z
      .array(
        z
          .object({
            detail: z.string().min(1).max(300),
            status: z.enum(["reported", "not_provided"]),
          })
          .strict(),
      )
      .max(30),
  })
  .strict();

export const surakshaOutputSchema = z
  .object({
    urgency: z.enum(["emergency", "urgent", "consultation", "general"]),
    urgencyRationale: z.string().min(1).max(1500),
    warningSigns: z.array(z.string().min(1).max(300)).max(15),
    recommendedNextSteps: z.array(z.string().min(1).max(500)).max(15),
    relevantRiskFactors: z.array(z.string().min(1).max(300)).max(15),
    uncertaintyAndLimitations: z.string().min(1).max(1200),
  })
  .strict();

export const shodhSynthesisSchema = z
  .object({
    evidenceSummary: z.string().max(3000),
    relevantStudies: z
      .array(
        z
          .object({
            pmid: z.string().regex(/^\d{1,12}$/),
            relevanceSummary: z.string().max(800),
          })
          .strict(),
      )
      .max(5),
  })
  .strict();

export const researchSourceSchema = z
  .object({
    title: z.string().min(1).max(500),
    authors: z.array(z.string().max(200)).max(20),
    journal: z.string().max(300),
    publicationDate: z.string().max(80),
    pmid: z.string().regex(/^\d{1,12}$/),
    doi: z.string().max(200).nullable(),
    url: z
      .string()
      .url()
      .refine((value) => /^https:\/\/pubmed\.ncbi\.nlm\.nih\.gov\/\d{1,12}\/$/.test(value)),
    abstract: z.string().max(3000),
    relevanceSummary: z.string().max(800),
  })
  .strict();

export const shodhOutputSchema = z
  .object({
    status: z.enum(["available", "empty", "unavailable", "skipped"]),
    query: z.string().max(500),
    evidenceSummary: z.string().max(3000),
    sources: z.array(researchSourceSchema).max(5),
    message: z.string().max(300),
  })
  .strict();

export const agentRunSchema = z
  .object({
    stage: z.enum(["bhasha", "lakshan", "suraksha", "shodh", "nidan"]),
    provider: z.enum(["groq", "gemini", "pubmed", "none"]),
    model: z.string().max(120),
    status: z.enum(["completed", "skipped", "unavailable"]),
    latencyMs: z.number().int().nonnegative().optional(),
    retryCount: z.number().int().nonnegative().optional(),
    tokenUsage: z.object({
      inputTokens: z.number().int().nonnegative(),
      outputTokens: z.number().int().nonnegative(),
      totalTokens: z.number().int().nonnegative(),
    }).strict().optional(),
  })
  .strict();

export type AssessmentLanguage = z.infer<typeof assessmentLanguageSchema>;
export type SymptomPayload = z.infer<typeof symptomPayloadSchema>;
export type MedicalContext = z.infer<typeof medicalContextSchema>;
export type BhashaOutput = z.infer<typeof bhashaOutputSchema>;
export type LakshanOutput = z.infer<typeof lakshanOutputSchema>;
export type SurakshaOutput = z.infer<typeof surakshaOutputSchema>;
export type ShodhOutput = z.infer<typeof shodhOutputSchema>;
export type ResearchSource = z.infer<typeof researchSourceSchema>;
export type AgentRun = z.infer<typeof agentRunSchema>;
