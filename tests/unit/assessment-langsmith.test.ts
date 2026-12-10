import { afterEach, describe, expect, it } from "vitest";

import { Client } from "langsmith";

import {
  createSafeLangSmithClientConfig,
  filterAssessmentTraceMetadata,
  getAssessmentTracingConfig,
  resetAssessmentTracingForTests,
} from "@/server/assessments/observability/langsmith";

afterEach(() => {
  delete process.env.LANGSMITH_TRACING;
  delete process.env.LANGSMITH_API_KEY;
  delete process.env.LANGSMITH_ENDPOINT;
  resetAssessmentTracingForTests();
});

describe("assessment LangSmith privacy and reliability", () => {
  it("redacts inputs, outputs, and errors through the installed LangSmith client", async () => {
    const client = new Client(createSafeLangSmithClientConfig("test-only-key"));
    const prepare = (client as unknown as {
      prepareRunCreateOrUpdateInputs: (run: Record<string, unknown>) => Promise<Record<string, unknown>>;
    }).prepareRunCreateOrUpdateInputs;
    const prepared = await prepare.call(client, {
      id: "trace-id",
      name: "LakshanOutput",
      inputs: { symptoms: "synthetic-private-symptom-marker" },
      outputs: { diagnosis: "synthetic-private-diagnosis-marker" },
      error: "synthetic-provider-error-with-sensitive-payload",
      extra: {
        metadata: {
          agent: "LakshanOutput",
          provider: "groq",
          model: "openai/gpt-oss-120b",
          attempt: 2,
          fallback: false,
          usage_metadata: { input_tokens: 31, output_tokens: 12, total_tokens: 43 },
          patientId: "synthetic-patient-id-marker",
          symptomText: "synthetic-private-symptom-marker",
        },
      },
    });

    const serialized = JSON.stringify(prepared);
    expect(serialized).not.toContain("synthetic-private-symptom-marker");
    expect(serialized).not.toContain("synthetic-private-diagnosis-marker");
    expect(serialized).not.toContain("synthetic-provider-error-with-sensitive-payload");
    expect(serialized).not.toContain("synthetic-patient-id-marker");
    expect(prepared.inputs).toEqual({});
    expect(prepared.outputs).toEqual({});
    expect(prepared.error).toBe("Assessment model operation failed.");
    expect((prepared.extra as { metadata: Record<string, unknown> }).metadata).toEqual({
      agent: "LakshanOutput",
      provider: "groq",
      model: "openai/gpt-oss-120b",
      attempt: 2,
      fallback: false,
      usage_metadata: { input_tokens: 31, output_tokens: 12, total_tokens: 43 },
    });
  });

  it("keeps only safe operational metadata, including numeric token counts", () => {
    expect(filterAssessmentTraceMetadata({
      workflow: "curalink_assessment",
      traceCorrelationId: "123e4567-e89b-42d3-a456-426614174000",
      agent: "NidanOutput",
      provider: "gemini",
      model: "gemini-3.8-flash",
      attempt: 4,
      fallback: true,
      usage_metadata: { input_tokens: 100, output_tokens: 40, total_tokens: 140, secret: "omit" },
      symptoms: "omit this",
      patientEmail: "omit@example.test",
    })).toEqual({
      workflow: "curalink_assessment",
      traceCorrelationId: "123e4567-e89b-42d3-a456-426614174000",
      agent: "NidanOutput",
      provider: "gemini",
      model: "gemini-3.8-flash",
      attempt: 4,
      fallback: true,
      usage_metadata: { input_tokens: 100, output_tokens: 40, total_tokens: 140 },
    });
  });

  it("returns a no-op tracer when monitoring is disabled or missing credentials", () => {
    process.env.LANGSMITH_TRACING = "false";
    const disabled = getAssessmentTracingConfig();
    expect(disabled.callbacks[0].name).toBe("langchain_tracer");
    expect(disabled.runName).toBe("curalink_assessment_workflow");

    resetAssessmentTracingForTests();
    process.env.LANGSMITH_TRACING = "true";
    const unconfigured = getAssessmentTracingConfig();
    expect(unconfigured.callbacks[0].name).toBe("langchain_tracer");
  });

  it("records only a safe provider failure category on an active trace", () => {
    process.env.LANGSMITH_TRACING = "true";
    process.env.LANGSMITH_API_KEY = "test-only-key";
    const tracer = getAssessmentTracingConfig().callbacks[0];
    const run = {
      error: "HTTP status 429: rate limit marker must not be exported",
      extra: { metadata: { provider: "groq", symptoms: "private symptom marker" } },
    };
    const onLLMError = Reflect.get(tracer, "onLLMError") as unknown as (input: typeof run) => void;
    onLLMError(run);

    expect(run.extra.metadata).toEqual({
      provider: "groq",
      symptoms: "private symptom marker",
      failureCategory: "rate_limit",
    });
    expect(filterAssessmentTraceMetadata(run.extra.metadata)).toEqual({
      provider: "groq",
      failureCategory: "rate_limit",
    });
  });
});
