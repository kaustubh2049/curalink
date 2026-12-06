import { afterEach, describe, expect, it, vi } from "vitest";
import { z } from "zod";

import {
  invokeStructuredWithFallback,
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
): StructuredOutputProviders {
  return {
    groq: () => groq,
    gemini: () => gemini,
    wait: async () => undefined,
  };
}

afterEach(() => vi.restoreAllMocks());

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
      provider: "groq",
      model: "groq-test-model",
    });
  });

  it("retries transient Groq errors before using Gemini", async () => {
    const groqCall = vi
      .fn<() => Promise<unknown>>()
      .mockRejectedValueOnce({ status: 503 })
      .mockRejectedValueOnce({ status: 429 })
      .mockRejectedValueOnce({ status: 503 });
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

    expect(groqCall).toHaveBeenCalledTimes(3);
    expect(geminiCall).toHaveBeenCalledTimes(1);
    expect(result.provider).toBe("gemini");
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

    expect(result).toEqual({
      output: { status: "limited", itemCount: 0 },
      provider: "gemini",
      model: "gemini-test-model",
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
