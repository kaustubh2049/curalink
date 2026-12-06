import { describe, expect, it, vi } from "vitest";

import {
  createLakshanOutputSchema,
  createLakshanPrompt,
} from "@/server/assessments/agents/lakshan";
import { createGeminiGenerationSchema } from "@/server/assessments/llm/structured-output";
import {
  invokeStructuredWithFallback,
  type StructuredOutputProviders,
  type StructuredProviderInvoker,
} from "@/server/assessments/llm/structured-output";

const symptoms = {
  primary: "Synthetic mild headache",
  additional: [],
  duration: "2 days",
  severity: 2,
  onset: "gradual" as const,
};
const input = {
  symptoms,
  bhasha: {
    originalSymptomText: JSON.stringify(symptoms),
    declaredLanguage: "English" as const,
    detectedLanguage: "English",
    normalizedSymptomDescription: "Synthetic mild headache",
    interpretations: [
      {
        originalPhrase: "Synthetic mild headache",
        normalizedMeaning: "Synthetic mild headache",
        certainty: "clear" as const,
      },
    ],
    translationUncertainty: "none" as const,
    ambiguousExpressions: [],
    clarificationRequired: false,
    clarificationQuestions: [],
  },
  medicalContext: {
    conditions: [],
    medications: [],
    allergies: [],
    surgeries: [],
    familyHistory: [],
  },
};
const validOutput = {
  structuredSymptoms: [
    {
      symptom: "Mild headache",
      bodyLocation: null,
      associatedSymptoms: [],
      negativeSymptoms: [],
      evidence: "Synthetic mild headache",
    },
  ],
  reportedDuration: "2 days",
  reportedSeverity: 2,
  onset: "gradual" as const,
  relevantMedicalHistory: [],
  relevantMedications: [],
  relevantAllergies: [],
  missingInformation: [],
  reportedVersusInferred: [
    { detail: "Mild headache", status: "reported" as const },
  ],
};

function invoker(
  provider: "groq" | "gemini",
  invoke: (prompt: string) => Promise<unknown>,
): StructuredProviderInvoker {
  return { provider, model: `${provider}-synthetic-test`, invoke };
}

function providers(
  groq: StructuredProviderInvoker,
  gemini: StructuredProviderInvoker = invoker("gemini", async () => validOutput),
): StructuredOutputProviders {
  return { groq: () => groq, gemini: () => gemini, wait: async () => undefined };
}

describe("Lakshan structured-output contract", () => {
  const schema = createLakshanOutputSchema(symptoms);
  const prompt = createLakshanPrompt(input);

  it("accepts a valid Groq result using the exact graph schema", async () => {
    const geminiInvoke = vi.fn(async () => validOutput);
    const result = await invokeStructuredWithFallback(
      prompt,
      schema,
      providers(
        invoker("groq", async () => validOutput),
        invoker("gemini", geminiInvoke),
      ),
      "LakshanOutput",
    );

    expect(schema.parse(result.output)).toEqual(validOutput);
    expect(result.provider).toBe("groq");
    expect(geminiInvoke).not.toHaveBeenCalled();
  });

  it("uses the same schema for Gemini after a Groq provider failure", async () => {
    const groq = vi.fn(async () => {
      throw Object.assign(new Error("synthetic Groq outage"), { status: 503 });
    });
    const gemini = vi.fn(async () => validOutput);
    const result = await invokeStructuredWithFallback(
      prompt,
      schema,
      providers(invoker("groq", groq), invoker("gemini", gemini)),
      "LakshanOutput",
    );

    expect(schema.parse(result.output)).toEqual(validOutput);
    expect(groq).toHaveBeenCalledTimes(3);
    expect(gemini).toHaveBeenCalledTimes(1);
    expect(result.provider).toBe("gemini");
  });

  it("rejects invalid structured output from either provider", async () => {
    const invalidGroq = { ...validOutput, reportedSeverity: 11 };
    const invalidGemini = { ...validOutput, onset: "unknown-onset" };

    await expect(
      invokeStructuredWithFallback(
        prompt,
        schema,
        providers(
          invoker("groq", async () => invalidGroq),
          invoker("gemini", async () => invalidGemini),
        ),
        "LakshanOutput",
      ),
    ).rejects.toMatchObject({
      name: "AggregateError",
      errors: [
        expect.objectContaining({ name: "InvalidStructuredOutputError" }),
        expect.objectContaining({ name: "InvalidStructuredOutputError" }),
      ],
    });
  });

  it("keeps full Zod bounds authoritative when the Gemini request schema omits provider state limits", async () => {
    const generationSchema = createGeminiGenerationSchema(schema);
    const oversizedOutput = {
      ...validOutput,
      missingInformation: Array.from({ length: 16 }, (_, index) => `Missing item ${index}`),
    };

    expect(generationSchema).toMatchObject({ type: "object" });
    expect(JSON.stringify(generationSchema)).not.toContain("maxItems");
    await expect(
      invokeStructuredWithFallback(
        prompt,
        schema,
        providers(
          invoker("groq", async () => oversizedOutput),
          invoker("gemini", async () => oversizedOutput),
        ),
        "LakshanOutput",
      ),
    ).rejects.toMatchObject({ name: "AggregateError" });
  });
});
