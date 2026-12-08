import { afterEach, describe, expect, it, vi } from "vitest";
import { z } from "zod";

const groqMocks = vi.hoisted(() => ({ invoke: vi.fn(), options: undefined as unknown, schema: undefined as unknown, structuredOptions: undefined as unknown }));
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

import {
  invokeStructuredWithFallback,
  createGroqStructuredInvoker,
  createGroqGenerationSchema,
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
    vi.stubEnv("GROQ_MAX_TOKENS_BHASHA", "777");
    vi.stubEnv("GROQ_MAX_TOKENS_LAKSHAN", "2400");
    vi.stubEnv("GROQ_MAX_TOKENS_SHODH", "889");
    vi.stubEnv("GROQ_MAX_TOKENS_SURAKSHA", "700");
    vi.stubEnv("GROQ_MAX_TOKENS_NIDAN", "1400");
    groqMocks.invoke.mockResolvedValueOnce({
      parsed: { status: "ok", itemCount: 1 },
      raw: {
        usage_metadata: { input_tokens: 123, output_tokens: 45, total_tokens: 168 },
        response_metadata: {},
      },
    });
    const groq = createGroqStructuredInvoker(resultSchema, "bhasha");
    const result = await invokeStructuredWithFallback(
      "Synthetic prompt",
      resultSchema,
      { groq: () => groq, gemini: () => { throw new Error("Gemini must not be called"); } },
      "BhashaOutput",
    );

    expect(result.agent).toBe("BhashaOutput");
    expect(result.provider).toBe("groq");
    expect(result.tokenUsage).toEqual({ inputTokens: 123, outputTokens: 45, totalTokens: 168 });
    expect(result.latencyMs).toEqual(expect.any(Number));
    expect(result.retryCount).toBe(0);
    expect(groqMocks.options).toMatchObject({ maxTokens: 777 });

    for (const [agent, expected] of [["lakshan", 2400], ["shodh", 889], ["suraksha", 700], ["nidan", 1400]] as const) {
      createGroqStructuredInvoker(resultSchema, agent);
      expect(groqMocks.options).toMatchObject({ maxTokens: expected });
    }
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
    const groq = createGroqStructuredInvoker(resultSchema, "bhasha");
    const gemini = invoker("gemini", async () => ({ status: "ok", itemCount: 2 }));
    const result = await invokeStructuredWithFallback(
      "Synthetic prompt",
      resultSchema,
      { groq: () => groq, gemini: () => gemini },
      "BhashaOutput",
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
