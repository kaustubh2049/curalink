import { afterEach, describe, expect, it, vi } from "vitest";
import { z } from "zod";

const groqMocks = vi.hoisted(() => ({ invoke: vi.fn(), options: undefined as unknown, schema: undefined as unknown, structuredOptions: undefined as unknown }));
const geminiMocks = vi.hoisted(() => ({ invoke: vi.fn(), options: undefined as unknown, schema: undefined as unknown, structuredOptions: undefined as unknown }));
vi.mock("@langchain/groq", () => ({
  ChatGroq: class {
    constructor(options: unknown) {
      groqMocks.options = options;
    }
    withStructuredOutput(schema: unknown, structuredOptions: unknown) {
      groqMocks.schema = schema;
      groqMocks.structuredOptions = structuredOptions;
      return { invoke: groqMocks.invoke };
    }
  },
}));
vi.mock("@langchain/google/node", () => ({
  ChatGoogle: class {
    constructor(options: unknown) {
      geminiMocks.options = options;
    }
    withStructuredOutput(schema: unknown, structuredOptions: unknown) {
      geminiMocks.schema = schema;
      geminiMocks.structuredOptions = structuredOptions;
      return { invoke: geminiMocks.invoke };
    }
  },
}));

import {
  shodhSynthesisSchema,
  surakshaOutputSchema,
  type SymptomPayload,
} from "@/server/assessments/agents/contracts";
import { createLakshanOutputSchema } from "@/server/assessments/agents/lakshan";
import { nidanOutputSchema } from "@/server/assessments/agents/nidan";
import {
  createGeminiGenerationSchema,
  invokeStructuredWithFallback,
  createGroqStructuredInvoker,
  createGeminiStructuredInvoker,
  createGroqGenerationSchema,
  classifyProviderFailure,
  type StructuredOutputProviders,
  type StructuredProviderInvoker,
} from "@/server/assessments/llm/structured-output";

const resultSchema = z
  .object({
    status: z.enum(["ok", "limited"]),
    itemCount: z.number().int().nonnegative(),
  })
  .strict();

function invoker(
  provider: "groq" | "gemini",
  invoke: (prompt: string) => Promise<unknown>,
): StructuredProviderInvoker {
  return { provider, model: `${provider}-test-model`, invoke };
}

function providers(
  groq: StructuredProviderInvoker,
  gemini: StructuredProviderInvoker = invoker("gemini", async () => ({
    status: "ok",
    itemCount: 2,
  })),
  options: { cooldown?: StructuredOutputProviders["cooldown"]; wait?: (ms: number) => Promise<void> } = {},
): StructuredOutputProviders {
  return {
    groq: () => groq,
    gemini: () => gemini,
    wait: options.wait ?? (async () => undefined),
    cooldown: options.cooldown ?? { remainingMs: () => 0, start: () => undefined },
  };
}

afterEach(() => {
  vi.restoreAllMocks();
  vi.unstubAllEnvs();
});

describe("structured assessment model calls", () => {
  it("normalizes the four active agent schemas for Groq strict mode", () => {
    const symptoms: SymptomPayload = {
      primary: "Synthetic headache",
      additional: [],
      duration: "2 days",
      severity: 2,
      onset: "gradual",
    };
    const schemas = [
      createLakshanOutputSchema(symptoms),
      surakshaOutputSchema,
      shodhSynthesisSchema,
      nidanOutputSchema,
    ];
    const constraints = new Set([
      "minimum",
      "maximum",
      "exclusiveMinimum",
      "exclusiveMaximum",
      "multipleOf",
      "minLength",
      "maxLength",
      "minItems",
      "maxItems",
      "minProperties",
      "maxProperties",
      "pattern",
      "format",
      "uniqueItems",
      "default",
    ]);

    function checkNode(node: unknown): void {
      if (Array.isArray(node)) {
        node.forEach(checkNode);
        return;
      }
      if (typeof node !== "object" || node === null) return;
      const record = node as Record<string, unknown>;
      for (const constraint of constraints) {
        expect(record).not.toHaveProperty(constraint);
      }
      if (record.type === "object") {
        const properties = record.properties as Record<string, unknown>;
        expect(record.additionalProperties).toBe(false);
        expect(record.required).toEqual(Object.keys(properties));
      }
      Object.values(record).forEach(checkNode);
    }

    for (const schema of schemas) {
      const source = z.toJSONSchema(schema);
      expect(JSON.stringify(source)).not.toContain('"$ref"');
      checkNode(createGroqGenerationSchema(schema));
    }
  });

  it("represents optional fields as required nullable provider fields and restores omission before Zod validation", async () => {
    const optionalSchema = z.object({
      requiredText: z.string().min(2),
      optionalText: z.string().optional(),
      optionalEnum: z.enum(["yes", "no"]).optional(),
      optionalNullable: z.string().nullable().optional(),
      nested: z.object({
        entries: z.array(z.object({ optionalValue: z.number().optional() }).strict()),
      }).strict(),
      nullableText: z.string().nullable(),
    }).strict();
    const generationSchema = createGroqGenerationSchema(optionalSchema);
    expect(generationSchema).toMatchObject({
      required: ["requiredText", "optionalText", "optionalEnum", "optionalNullable", "nested", "nullableText"],
      properties: {
        optionalText: { type: ["string", "null"] },
        optionalEnum: { anyOf: [{ type: "string", enum: ["yes", "no"] }, { type: "null" }] },
      },
    });

    vi.stubEnv("GROQ_API_KEY", "unit-test-groq-key");
    vi.stubEnv("GROQ_MODEL", "openai/gpt-oss-120b");
    vi.stubEnv("GROQ_MAX_TOKENS_LAKSHAN", "2400");
    vi.stubEnv("GROQ_MAX_TOKENS_SHODH", "1400");
    vi.stubEnv("GROQ_MAX_TOKENS_SURAKSHA", "1600");
    vi.stubEnv("GROQ_MAX_TOKENS_NIDAN", "2200");
    groqMocks.invoke.mockResolvedValueOnce({
      parsed: {
        requiredText: "valid",
        optionalText: null,
        optionalEnum: null,
        optionalNullable: null,
        nested: { entries: [{ optionalValue: null }] },
        nullableText: null,
      },
      raw: { response_metadata: {} },
    });
    const groq = createGroqStructuredInvoker(optionalSchema, "lakshan");
    const result = await invokeStructuredWithFallback(
      "Synthetic prompt",
      optionalSchema,
      { groq: () => groq, gemini: () => { throw new Error("Gemini must not be called"); } },
    );

    expect(result.output).toEqual({
      requiredText: "valid",
      optionalNullable: null,
      nested: { entries: [{}] },
      nullableText: null,
    });
    expect(optionalSchema.safeParse({ requiredText: "valid", optionalText: null }).success).toBe(false);
    expect(optionalSchema.safeParse({
      requiredText: "valid",
      nested: { entries: [] },
      nullableText: null,
    }).success).toBe(true);
  });

  it("keeps Zod constraints authoritative when provider-only constraints are omitted", async () => {
    const boundedSchema = z.object({
      code: z.string().regex(/^[A-Z]{3}$/),
      count: z.number().min(1).max(5),
      tags: z.array(z.string()).max(2),
    }).strict();
    const generationSchema = createGroqGenerationSchema(boundedSchema);
    const invalidOutput = { code: "bad", count: 0, tags: ["a", "b", "c"] };

    expect(JSON.stringify(generationSchema)).not.toMatch(/pattern|minItems|maxItems|minimum|maximum/);
    expect(boundedSchema.safeParse(invalidOutput).success).toBe(false);
    await expect(
      invokeStructuredWithFallback(
        "Synthetic prompt",
        boundedSchema,
        providers(
          invoker("groq", async () => invalidOutput),
          invoker("gemini", async () => invalidOutput),
        ),
      ),
    ).rejects.toMatchObject({ name: "AggregateError" });
  });

  it("leaves Gemini generation-schema handling unchanged", () => {
    const defaultSchema = z.object({
      value: z.string().default("application default"),
    }).strict();
    const groqSchema = createGroqGenerationSchema(defaultSchema);
    const geminiSchema = createGeminiGenerationSchema(defaultSchema);

    expect(groqSchema).not.toHaveProperty("properties.value.default");
    expect(geminiSchema).toHaveProperty("properties.value.default", "application default");
  });

  it("returns Groq output after validating it with the supplied Zod schema", async () => {
    const result = await invokeStructuredWithFallback(
      "Synthetic prompt",
      resultSchema,
      providers(
        invoker("groq", async () => ({ status: "ok", itemCount: 2 })),
      ),
    );

    expect(result).toEqual({
      output: { status: "ok", itemCount: 2 },
      agent: "AgentOutput",
      provider: "groq",
      model: "groq-test-model",
      latencyMs: expect.any(Number),
      retryCount: 0,
    });
  });

  it("captures actual Groq input, output, and total token usage", async () => {
    vi.stubEnv("GROQ_API_KEY", "unit-test-groq-key");
    vi.stubEnv("GROQ_MODEL", "synthetic-test-model");
    vi.stubEnv("GROQ_MAX_TOKENS_LAKSHAN", "2400");
    vi.stubEnv("GROQ_MAX_TOKENS_SHODH", "1400");
    vi.stubEnv("GROQ_MAX_TOKENS_SURAKSHA", "1600");
    vi.stubEnv("GROQ_MAX_TOKENS_NIDAN", "2200");
    groqMocks.invoke.mockResolvedValueOnce({
      parsed: { status: "ok", itemCount: 1 },
      raw: {
        usage_metadata: { input_tokens: 123, output_tokens: 45, total_tokens: 168 },
        response_metadata: {},
      },
    });
    const groq = createGroqStructuredInvoker(resultSchema, "lakshan");
    const result = await invokeStructuredWithFallback(
      "Synthetic prompt",
      resultSchema,
      { groq: () => groq, gemini: () => { throw new Error("Gemini must not be called"); } },
      "LakshanOutput",
    );

    expect(result.agent).toBe("LakshanOutput");
    expect(result.provider).toBe("groq");
    expect(result.tokenUsage).toEqual({ inputTokens: 123, outputTokens: 45, totalTokens: 168 });
    expect(result.latencyMs).toEqual(expect.any(Number));
    expect(result.retryCount).toBe(0);
    expect(groqMocks.options).toMatchObject({ maxTokens: 2400 });

    for (const [agent, expected] of [["lakshan", 2400], ["shodh", 1400], ["suraksha", 1600], ["nidan", 2200]] as const) {
      const invoker = createGroqStructuredInvoker(resultSchema, agent);
      expect(invoker.maxCompletionTokens).toBe(expected);
      expect(groqMocks.options).toMatchObject({ maxTokens: expected });
    }
  });

  it("classifies completion exhaustion separately from schema, JSON, network, and quota failures", () => {
    expect(classifyProviderFailure(Object.assign(
      new Error("max completion tokens reached before generating a valid document"),
      { status: 400, code: "json_validate_failed" },
    ))).toBe("completion_token_exhaustion");
    expect(classifyProviderFailure(Object.assign(new Error("Invalid JSON schema: unsupported field"), {
      status: 400,
      code: "invalid_json_schema",
    }))).toBe("json_schema_incompatibility");
    expect(classifyProviderFailure(Object.assign(new Error("Generated JSON is invalid"), {
      status: 400,
      code: "json_validate_failed",
    }))).toBe("invalid_generated_json");
    expect(classifyProviderFailure({ status: 429 })).toBe("rate_limit");
    expect(classifyProviderFailure(Object.assign(new Error("socket reset"), {
      name: "APIConnectionError",
    }))).toBe("network_error");
  });

  it("sends Groq a strict-schema-compatible enum for dynamic literals while retaining Zod validation", async () => {
    const dynamicSchema = z.object({
      reportedDuration: z.literal("2 days"),
      reportedSeverity: z.literal(2),
    }).strict();
    const generationSchema = createGroqGenerationSchema(dynamicSchema);
    expect(generationSchema).toMatchObject({
      properties: {
        reportedDuration: { enum: ["2 days"] },
        reportedSeverity: { enum: [2] },
      },
    });
    expect(JSON.stringify(generationSchema)).not.toContain('"const"');

    vi.stubEnv("GROQ_API_KEY", "unit-test-groq-key");
    vi.stubEnv("GROQ_MODEL", "openai/gpt-oss-120b");
    groqMocks.invoke.mockResolvedValueOnce({
      parsed: { reportedDuration: "2 days", reportedSeverity: 2 },
      raw: { response_metadata: {} },
    });
    const groq = createGroqStructuredInvoker(dynamicSchema, "lakshan");
    await invokeStructuredWithFallback(
      "Synthetic prompt",
      dynamicSchema,
      { groq: () => groq, gemini: () => { throw new Error("Gemini must not be called"); } },
      "LakshanOutput",
    );
    expect(groqMocks.schema).toMatchObject({
      properties: {
        reportedDuration: { enum: ["2 days"] },
        reportedSeverity: { enum: [2] },
      },
    });
    expect(groqMocks.structuredOptions).toMatchObject({ method: "jsonSchema", strict: true, includeRaw: true });
  });

  it("rejects a valid-looking Groq parse when the provider reports token truncation", async () => {
    vi.stubEnv("GROQ_API_KEY", "unit-test-groq-key");
    vi.stubEnv("GROQ_MODEL", "synthetic-test-model");
    groqMocks.invoke.mockResolvedValueOnce({
      parsed: { status: "ok", itemCount: 1 },
      raw: { usage_metadata: { input_tokens: 20, output_tokens: 4, total_tokens: 24 }, response_metadata: { finish_reason: "length" } },
    });
    const groq = createGroqStructuredInvoker(resultSchema, "lakshan");
    const gemini = invoker("gemini", async () => ({ status: "ok", itemCount: 2 }));
    const result = await invokeStructuredWithFallback(
      "Synthetic prompt",
      resultSchema,
      { groq: () => groq, gemini: () => gemini },
      "LakshanOutput",
    );
    expect(result.provider).toBe("gemini");
    expect(result.output).toEqual({ status: "ok", itemCount: 2 });
  });

  it("retries transient service errors and switches to Gemini immediately on an unhinted 429", async () => {
    const groqCall = vi
      .fn<() => Promise<unknown>>()
      .mockRejectedValueOnce({ status: 503 })
      .mockRejectedValueOnce({ status: 429 });
    const geminiCall = vi
      .fn<() => Promise<unknown>>()
      .mockResolvedValue({ status: "ok", itemCount: 2 });

    const result = await invokeStructuredWithFallback(
      "Synthetic prompt",
      resultSchema,
      providers(
        invoker("groq", groqCall),
        invoker("gemini", geminiCall),
      ),
    );

    expect(groqCall).toHaveBeenCalledTimes(2);
    expect(geminiCall).toHaveBeenCalledTimes(1);
    expect(result.provider).toBe("gemini");
  });

  it("passes safe attempt and fallback metadata for an individual agent's provider calls", async () => {
    const groqCall = vi.fn().mockRejectedValue({ status: 400 });
    const geminiCall = vi.fn().mockResolvedValue({ status: "ok", itemCount: 2 });

    await invokeStructuredWithFallback(
      "Synthetic prompt",
      resultSchema,
      providers(invoker("groq", groqCall), invoker("gemini", geminiCall)),
      "LakshanOutput",
    );

    expect(groqCall).toHaveBeenCalledWith("Synthetic prompt", { attempt: 1 });
    expect(geminiCall).toHaveBeenCalledWith("Synthetic prompt", { attempt: 2, fallback: true });
  });

  it("attaches agent, provider, model, retry, and fallback metadata to both LangChain model runs", async () => {
    vi.stubEnv("GROQ_API_KEY", "unit-test-groq-key");
    vi.stubEnv("GROQ_MODEL", "synthetic-groq-model");
    vi.stubEnv("GEMINI_API_KEY", "unit-test-gemini-key");
    vi.stubEnv("GEMINI_MODEL", "synthetic-gemini-model");
    groqMocks.invoke.mockRejectedValueOnce({ status: 400 });
    geminiMocks.invoke.mockResolvedValueOnce({ status: "ok", itemCount: 2 });
    const groq = createGroqStructuredInvoker(resultSchema, "suraksha");
    const gemini = createGeminiStructuredInvoker(resultSchema, "jsonSchema", resultSchema, "suraksha");

    const result = await invokeStructuredWithFallback(
      "Synthetic prompt",
      resultSchema,
      { groq: () => groq, gemini: () => gemini },
      "SurakshaOutput",
    );

    expect(result.provider).toBe("gemini");
    expect(groqMocks.invoke.mock.calls[0]?.[1]).toMatchObject({
      metadata: {
        agent: "SurakshaOutput",
        provider: "groq",
        model: (groqMocks.options as { model: string }).model,
        attempt: 1,
        fallback: false,
      },
    });
    expect(geminiMocks.invoke.mock.calls[0]?.[1]).toMatchObject({
      metadata: {
        agent: "SurakshaOutput",
        provider: "gemini",
        model: (geminiMocks.options as { model: string }).model,
        attempt: 2,
        fallback: true,
      },
    });
  });

  it("respects a short Retry-After before retrying Groq", async () => {
    const groqCall = vi.fn<() => Promise<unknown>>()
      .mockRejectedValueOnce({ status: 429, headers: new Headers({ "retry-after": "2" }) })
      .mockResolvedValueOnce({ status: "ok", itemCount: 1 });
    const waits: number[] = [];
    const result = await invokeStructuredWithFallback(
      "Synthetic prompt",
      resultSchema,
      providers(invoker("groq", groqCall), undefined, { wait: async (ms) => { waits.push(ms); } }),
    );
    expect(waits).toEqual([2000]);
    expect(groqCall).toHaveBeenCalledTimes(2);
    expect(result.provider).toBe("groq");
    expect(result.retryCount).toBe(1);
  });

  it("uses cooldown to skip Groq on later calls after a long Retry-After", async () => {
    let remaining = 0;
    const cooldown = {
      remainingMs: () => remaining,
      start: (ms: number) => { remaining = ms; },
    };
    const groqCall = vi.fn<() => Promise<unknown>>()
      .mockRejectedValueOnce({ status: 429, headers: new Headers({ "retry-after": "30" }) });
    const geminiCall = vi.fn(async () => ({ status: "ok", itemCount: 2 }));
    const dependency = providers(invoker("groq", groqCall), invoker("gemini", geminiCall), { cooldown });

    const first = await invokeStructuredWithFallback("Synthetic prompt", resultSchema, dependency);
    const second = await invokeStructuredWithFallback("Synthetic prompt", resultSchema, dependency);

    expect(first.provider).toBe("gemini");
    expect(second.provider).toBe("gemini");
    expect(groqCall).toHaveBeenCalledTimes(1);
    expect(geminiCall).toHaveBeenCalledTimes(2);
    expect(remaining).toBe(30_000);
  });

  it("recognizes LangChain Google HTTP statusCode errors as provider failures", async () => {
    const requestError = Object.assign(new Error("temporary provider issue"), {
      name: "RequestError",
      statusCode: 503,
    });
    const groqCall = vi.fn(async () => { throw requestError; });
    const geminiCall = vi.fn(async () => ({ status: "ok", itemCount: 2 }));

    const result = await invokeStructuredWithFallback(
      "Synthetic prompt",
      resultSchema,
      providers(
        invoker("groq", groqCall),
        invoker("gemini", geminiCall),
      ),
    );

    expect(groqCall).toHaveBeenCalledTimes(3);
    expect(geminiCall).toHaveBeenCalledTimes(1);
    expect(result.provider).toBe("gemini");
  });

  it("does not fall back for non-provider application errors", async () => {
    const geminiCall = vi.fn(async () => ({ status: "ok", itemCount: 2 }));
    const appError = new Error("invalid assessment input");

    await expect(
      invokeStructuredWithFallback(
        "Synthetic prompt",
        resultSchema,
        providers(
          invoker("groq", async () => {
            throw appError;
          }),
          invoker("gemini", geminiCall),
        ),
      ),
    ).rejects.toBe(appError);
    expect(geminiCall).not.toHaveBeenCalled();
  });

  it("uses Gemini when Groq returns output outside the shared schema", async () => {
    const result = await invokeStructuredWithFallback(
      "Synthetic prompt",
      resultSchema,
      providers(
        invoker("groq", async () => ({ status: "unexpected", itemCount: -1 })),
        invoker("gemini", async () => ({ status: "limited", itemCount: 0 })),
      ),
    );

    expect(result).toMatchObject({
      output: { status: "limited", itemCount: 0 },
      agent: "AgentOutput",
      provider: "gemini",
      model: "gemini-test-model",
      latencyMs: expect.any(Number),
      retryCount: 0,
    });
  });

  it("rejects a failed Groq JSON parse and falls back to a complete schema-valid Gemini result", async () => {
    vi.stubEnv("GROQ_API_KEY", "unit-test-groq-key");
    vi.stubEnv("GROQ_MODEL", "openai/gpt-oss-120b");
    vi.stubEnv("GROQ_MAX_TOKENS_SURAKSHA", "1600");
    groqMocks.invoke.mockResolvedValueOnce({
      parsed: null,
      raw: { response_metadata: { finish_reason: "stop" } },
    });
    const groq = createGroqStructuredInvoker(resultSchema, "suraksha");
    const result = await invokeStructuredWithFallback(
      "Synthetic prompt",
      resultSchema,
      {
        groq: () => groq,
        gemini: () => invoker("gemini", async () => ({ status: "ok", itemCount: 2 })),
      },
      "SurakshaOutput",
    );

    expect(result.provider).toBe("gemini");
    expect(result.output).toEqual({ status: "ok", itemCount: 2 });
    expect(classifyProviderFailure(new Error("groq returned output that did not match the required schema.")))
      .toBe("invalid_structured_output");
  });

  it("rejects Gemini output that violates the same schema", async () => {
    await expect(
      invokeStructuredWithFallback(
        "Synthetic prompt",
        resultSchema,
        providers(
          invoker("groq", async () => {
            throw { status: 503 };
          }),
          invoker("gemini", async () => ({ status: "bad", itemCount: "2" })),
        ),
      ),
    ).rejects.toThrow("could not produce a valid structured response");
  });

  it("fails the call when both providers fail rather than returning partial output", async () => {
    await expect(
      invokeStructuredWithFallback(
        "Synthetic prompt",
        resultSchema,
        providers(
          invoker("groq", async () => {
            throw { status: 503 };
          }),
          invoker("gemini", async () => {
            throw { status: 503 };
          }),
        ),
      ),
    ).rejects.toThrow("Groq and Gemini could not produce a valid structured response");
  });

  it("does not fall back for errors marked as application errors", async () => {
    const geminiCall = vi.fn(async () => ({ status: "ok", itemCount: 2 }));
    const validationError = Object.assign(new Error("invalid patient input"), {
      code: "VALIDATION_ERROR",
      status: 400,
    });
    await expect(
      invokeStructuredWithFallback(
        "Synthetic prompt",
        resultSchema,
        providers(
          invoker("groq", async () => { throw validationError; }),
          invoker("gemini", geminiCall),
        ),
      ),
    ).rejects.toBe(validationError);
    expect(geminiCall).not.toHaveBeenCalled();
  });
});
