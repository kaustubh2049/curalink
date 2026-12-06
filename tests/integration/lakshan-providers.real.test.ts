import { describe, expect, it } from "vitest";

import { lakshanOutputSchema } from "@/server/assessments/agents/contracts";
import {
  createLakshanOutputSchema,
  createLakshanPrompt,
  runLakshanAgent,
} from "@/server/assessments/agents/lakshan";
import {
  createGeminiGenerationSchema,
  createGeminiStructuredInvoker,
  createGroqStructuredInvoker,
  invokeStructuredWithFallback,
} from "@/server/assessments/llm/structured-output";
import { loadLocalIntegrationEnv } from "./load-local-integration-env";

const enabled = process.env.RUN_LAKSHAN_PROVIDER_INTEGRATION === "true";
if (enabled) loadLocalIntegrationEnv();

const hasProviders = Boolean(
  process.env.GROQ_API_KEY?.trim() && process.env.GEMINI_API_KEY?.trim(),
);
const integrationTest = enabled && hasProviders ? it : it.skip;
const symptoms = {
  primary: "Mild headache",
  additional: [],
  duration: "2 days",
  severity: 2,
  onset: "gradual" as const,
};
const bhasha = {
  originalSymptomText: JSON.stringify(symptoms),
  declaredLanguage: "English" as const,
  detectedLanguage: "English",
  normalizedSymptomDescription: "Mild headache",
  interpretations: [
    {
      originalPhrase: "Mild headache",
      normalizedMeaning: "Mild headache",
      certainty: "clear" as const,
    },
  ],
  translationUncertainty: "none" as const,
  ambiguousExpressions: [],
  clarificationRequired: false,
  clarificationQuestions: [],
};
const agentInput = {
  symptoms,
  bhasha,
  medicalContext: {
    conditions: [],
    medications: [],
    allergies: [],
    surgeries: [],
    familyHistory: [],
  },
};

describe("real Lakshan provider integration (synthetic data only)", () => {
  integrationTest("returns schema-valid output for a fixed synthetic Bhasha result", async () => {
    const result = await runLakshanAgent(agentInput);

    expect(lakshanOutputSchema.safeParse(result.output).success).toBe(true);
    expect(result.output.reportedDuration).toBe("2 days");
    expect(result.output.reportedSeverity).toBe(2);
    expect(result.output.onset).toBe("gradual");
    expect(["groq", "gemini"]).toContain(result.run.provider);
  }, 120_000);

  integrationTest("runs the exact Lakshan schema on Groq alone", async () => {
    const schema = createLakshanOutputSchema(symptoms);
    const result = await invokeStructuredWithFallback(
      createLakshanPrompt(agentInput),
      schema,
      {
        groq: () => createGroqStructuredInvoker(schema),
        gemini: () => { throw new Error("Gemini should not be called in the Groq-only check."); },
        wait: async () => undefined,
      },
      "LakshanOutput",
    );

    expect(schema.safeParse(result.output).success).toBe(true);
    expect(result.provider).toBe("groq");
  }, 60_000);

  integrationTest("runs the exact Lakshan schema on Gemini alone", async () => {
    const schema = createLakshanOutputSchema(symptoms);
    const invoker = createGeminiStructuredInvoker(
      schema,
      "jsonSchema",
      createGeminiGenerationSchema(schema),
    );
    const raw = await invoker.invoke(createLakshanPrompt(agentInput));

    expect(schema.safeParse(raw).success).toBe(true);
    expect(invoker.provider).toBe("gemini");
  }, 60_000);

  integrationTest("falls back from a failed Groq call to Gemini using the exact Lakshan schema", async () => {
    const schema = createLakshanOutputSchema(symptoms);
    const result = await invokeStructuredWithFallback(
      createLakshanPrompt(agentInput),
      schema,
      {
        groq: () => ({
          provider: "groq",
          model: "synthetic-failing-groq",
          invoke: async () => { throw Object.assign(new Error("synthetic Groq outage"), { status: 503 }); },
        }),
        gemini: () => createGeminiStructuredInvoker(
          schema,
          "jsonSchema",
          createGeminiGenerationSchema(schema),
        ),
        wait: async () => undefined,
      },
      "LakshanOutput",
      "jsonSchema",
      createGeminiGenerationSchema(schema),
    );

    expect(schema.safeParse(result.output).success).toBe(true);
    expect(result.provider).toBe("gemini");
  }, 60_000);
});
