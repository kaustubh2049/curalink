import { GoogleGenAI } from "@google/genai";
import { z } from "zod";

import type { IAssessment } from "@/server/models/Assessment";

// --------------------------------------------------
// 1. Define the expected Gemini response structure
// --------------------------------------------------

const reportSchema = z.object({
  summary: z.string(),

  possibleExplanations: z.array(
    z.object({
      name: z.string(),
      reason: z.string(),
    }),
  ),

  urgency: z.enum(["emergency", "urgent", "routine"]),

  urgencyReason: z.string(),

  warningSigns: z.array(z.string()),

  recommendations: z.array(z.string()),

  disclaimer: z.string(),
});

export type AssessmentReport = z.infer<typeof reportSchema>;

// --------------------------------------------------
// 2. Initialize Gemini
// --------------------------------------------------

function getGeminiClient() {
  const apiKey = process.env.GEMINI_API_KEY;

  if (!apiKey) {
    throw new Error("GEMINI_API_KEY is not configured.");
  }

  return new GoogleGenAI({ apiKey });
}

// --------------------------------------------------
// 3. Sleep helper
// --------------------------------------------------

function sleep(ms: number): Promise<void> {
  return new Promise((resolve) => {
    setTimeout(resolve, ms);
  });
}

// --------------------------------------------------
// 4. Identify temporary Gemini errors
// --------------------------------------------------

function isRetryableError(error: unknown): boolean {
  const message = error instanceof Error ? error.message : String(error);

  return (
    /\b(429|500|502|503|504)\b/.test(message) ||
    /UNAVAILABLE|RESOURCE_EXHAUSTED|INTERNAL/i.test(message)
  );
}

// --------------------------------------------------
// 5. Generate content with retry handling
// --------------------------------------------------

async function generateWithRetry(
  ai: GoogleGenAI,
  model: string,
  prompt: string,
) {
  const maxAttempts = 3;

  const retryDelays = [2000, 5000];

  for (let attempt = 1; attempt <= maxAttempts; attempt++) {
    try {
      console.log(`Gemini request: attempt ${attempt}/${maxAttempts}`);

      const response = await ai.models.generateContent({
        model,

        contents: prompt,

        config: {
          temperature: 0.2,
          responseMimeType: "application/json",
        },
      });

      return response;
    } catch (error) {
      const retryable = isRetryableError(error);

      if (!retryable || attempt === maxAttempts) {
        throw error;
      }

      const delay = retryDelays[attempt - 1];

      console.warn(
        `Gemini temporarily unavailable. Retrying in ${delay / 1000} seconds.`,
      );

      await sleep(delay);
    }
  }

  throw new Error("Gemini generation failed after all retry attempts.");
}

// --------------------------------------------------
// 6. Generate the patient assessment report
// --------------------------------------------------

export async function generateAssessmentReport(
  assessment: IAssessment,
  medicalContext?: unknown,
): Promise<AssessmentReport> {
  const ai = getGeminiClient();

  const model = process.env.GEMINI_MODEL;

  if (!model) {
    throw new Error("GEMINI_MODEL is not configured.");
  }

  // ----------------------------------------------
  // Build the AI prompt
  // ----------------------------------------------

  const prompt = `
You are an AI health information assistant.

Your task is to analyze the symptoms submitted
by the patient and generate an informational
health assessment.

IMPORTANT MEDICAL SAFETY RULES:

1. Never claim to provide a confirmed diagnosis.

2. Do not prescribe medicines or dosages.

3. Explain possible causes as possibilities,
   not confirmed medical conditions.

4. Consider the patient's medical history
   when available.

5. Identify warning signs requiring urgent
   medical attention.

6. If symptoms indicate a possible emergency,
   clearly recommend immediate medical care.

7. Never invent medical research sources
   or scientific references.

8. If information is insufficient, clearly
   mention the uncertainty.

9. Do not replace professional medical advice.

10. Write the complete report in the requested
    language.

PATIENT SYMPTOMS:

${JSON.stringify(assessment.symptoms, null, 2)}

INPUT LANGUAGE:

${assessment.inputLanguage}

PREFERRED REPORT LANGUAGE:

${assessment.preferredLanguage}

PATIENT MEDICAL CONTEXT:

${JSON.stringify(medicalContext ?? {}, null, 2)}

Return valid JSON with exactly this structure:

{
  "summary": "A summary of the patient's symptoms",

  "possibleExplanations": [
    {
      "name": "Possible explanation",
      "reason": "Why this may explain the symptoms"
    }
  ],

  "urgency": "emergency | urgent | routine",

  "urgencyReason": "Explain the urgency assessment",

  "warningSigns": [
    "Warning sign 1"
  ],

  "recommendations": [
    "Recommendation 1"
  ],

  "disclaimer": "Medical disclaimer"
}

Return JSON only.
Do not include Markdown code fences.
`;

  // ----------------------------------------------
  // Call Gemini with retry handling
  // ----------------------------------------------

  const startTime = Date.now();

  console.log("Starting Gemini assessment...");

  const response = await generateWithRetry(ai, model, prompt);

  console.log(
    `Gemini response received in ${((Date.now() - startTime) / 1000).toFixed(
      2,
    )} seconds.`,
  );

  // ----------------------------------------------
  // Extract response
  // ----------------------------------------------

  const responseText = response.text?.trim();

  if (!responseText) {
    throw new Error("Gemini returned an empty response.");
  }

  // Remove Markdown fences if Gemini includes them.

  const cleanedResponse = responseText
    .replace(/^```json\s*/i, "")
    .replace(/^```\s*/i, "")
    .replace(/\s*```$/, "")
    .trim();

  // ----------------------------------------------
  // Parse and validate JSON
  // ----------------------------------------------

  let parsedResponse: unknown;

  try {
    parsedResponse = JSON.parse(cleanedResponse);
  } catch {
    throw new Error("Gemini returned invalid JSON.");
  }

  const validatedReport = reportSchema.safeParse(parsedResponse);

  if (!validatedReport.success) {
    console.error(
      "Invalid Gemini report structure:",
      validatedReport.error.issues,
    );

    throw new Error("Gemini returned an invalid assessment structure.");
  }

  console.log("Gemini assessment generated successfully.");

  return validatedReport.data;
}
