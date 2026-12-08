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
  inputLanguage: "English" as const,
  preferredLanguage: "English" as const,
  medicalContext: {
    conditions: [],
    medications: [],
    allergies: [],
    surgeries: [],
    familyHistory: [],
  },
};
const validOutput = {
  researchSearchTerms: ["headache"],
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

  it("accepts a large complete Lakshan response without weakening field validation", async () => {
    const largeOutput = {
      ...validOutput,
      structuredSymptoms: Array.from({ length: 25 }, (_, index) => ({
        symptom: `Synthetic symptom ${index + 1}`,
        bodyLocation: null,
        associatedSymptoms: [],
        negativeSymptoms: [],
        evidence: `Synthetic evidence ${index + 1}`,
      })),
    };
    const result = await invokeStructuredWithFallback(
      prompt,
      schema,
      providers(invoker("groq", async () => largeOutput)),
      "LakshanOutput",
    );

    expect(schema.parse(result.output).structuredSymptoms).toHaveLength(25);
    expect(result.provider).toBe("groq");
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

  it("classifies Groq json_validate_failed as a non-retryable provider error and falls back once", async () => {
    const groqError = Object.assign(new Error("Failed to validate JSON. Please adjust your prompt."), {
      name: "APIError",
      status: 400,
      code: "json_validate_failed",
    });
    const groq = vi.fn(async () => { throw groqError; });
    const gemini = vi.fn(async () => validOutput);
    const result = await invokeStructuredWithFallback(
      prompt,
      schema,
      providers(invoker("groq", groq), invoker("gemini", gemini)),
      "LakshanOutput",
    );

    expect(result.provider).toBe("gemini");
    expect(result.output).toEqual(validOutput);
    expect(groq).toHaveBeenCalledTimes(1);
    expect(gemini).toHaveBeenCalledTimes(1);
  });

  it("falls back after Groq reports truncated completion and preserves Gemini timeout failure", async () => {
    const groqTruncated = Object.assign(
      new Error("max completion tokens reached before generating a valid document"),
      { name: "APIError", status: 400, code: "json_validate_failed" },
    );
    const geminiTimeout = Object.assign(
      new Error("The operation was aborted due to timeout"),
      { name: "TimeoutError" },
    );
    const groq = vi.fn(async () => { throw groqTruncated; });
    const gemini = vi.fn(async () => { throw geminiTimeout; });

    await expect(
      invokeStructuredWithFallback(
        prompt,
        schema,
        providers(invoker("groq", groq), invoker("gemini", gemini)),
        "LakshanOutput",
      ),
    ).rejects.toMatchObject({
      name: "AggregateError",
      errors: [groqTruncated, geminiTimeout],
    });
    expect(groq).toHaveBeenCalledTimes(1);
    expect(gemini).toHaveBeenCalledTimes(1);
  });

  it("rejects missing required Lakshan fields even if both providers return JSON", async () => {
    const missingFieldOutput = Object.fromEntries(
      Object.entries(validOutput).filter(([key]) => key !== "missingInformation"),
    );
    const groq = vi.fn(async () => missingFieldOutput);
    const gemini = vi.fn(async () => missingFieldOutput);

    await expect(
      invokeStructuredWithFallback(
        prompt,
        schema,
        providers(invoker("groq", groq), invoker("gemini", gemini)),
        "LakshanOutput",
      ),
    ).rejects.toMatchObject({
      name: "AggregateError",
      errors: [
        expect.objectContaining({ name: "InvalidStructuredOutputError" }),
        expect.objectContaining({ name: "InvalidStructuredOutputError" }),
      ],
    });
    expect(groq).toHaveBeenCalledTimes(1);
    expect(gemini).toHaveBeenCalledTimes(1);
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
