import { describe, expect, it } from "vitest";

import {
  createGeminiStructuredInvoker,
  invokeStructuredWithFallback,
} from "@/server/assessments/llm/structured-output";
import { bhashaOutputSchema } from "@/server/assessments/agents/contracts";
import { loadLocalIntegrationEnv } from "./load-local-integration-env";

const enabled = process.env.RUN_ASSESSMENT_PROVIDER_INTEGRATION === "true";
if (enabled) loadLocalIntegrationEnv();

const hasGeminiKey = Boolean(process.env.GEMINI_API_KEY?.trim());
const integrationTest = enabled && hasGeminiKey ? it : it.skip;
const syntheticSymptoms = {
  primary: "Mild headache",
  additional: [],
  duration: "2 days",
  severity: 2,
  onset: "gradual" as const,
};
const prompt = `Synthetic integration check only. Preserve this exact original symptom payload: ${JSON.stringify(syntheticSymptoms)}. Return a BhashaOutput object with declaredLanguage "English", concise English normalization, detectedLanguage "English", no ambiguity, and all required arrays present.`;

describe("real Gemini structured-output integration (synthetic data only)", () => {
  integrationTest("uses the configured Gemini model for the failed Groq call", async () => {
    const result = await invokeStructuredWithFallback(prompt, bhashaOutputSchema, {
      groq: () => ({
        provider: "groq",
        model: "synthetic-failing-groq",
        invoke: async () => {
          throw { status: 503 };
        },
      }),
      gemini: () => createGeminiStructuredInvoker(bhashaOutputSchema),
      wait: async () => undefined,
    }, "BhashaOutput");
    expect(result).toMatchObject({
      output: {
        declaredLanguage: "English",
      },
      provider: "gemini",
    });
    expect(result.model).toBeTruthy();
  }, 60_000);
});
