import { ChatGoogle } from "@langchain/google/node";
import { ChatGroq } from "@langchain/groq";
import { z } from "zod";

import {
  getAIEnvironment,
  getGeminiEnvironment,
} from "@/server/validation/env";
import { logAssessmentOperation } from "@/server/ai/assessment-logger";
import {
  isZodError,
  logProviderError,
  logZodDiagnostics,
} from "@/server/assessments/diagnostics";

const GROQ_MAX_ATTEMPTS = 3;
const GROQ_TIMEOUT_MS = 25_000;
const GEMINI_TIMEOUT_MS = 40_000;
const TRANSIENT_STATUSES = new Set([408, 429, 500, 502, 503, 504]);

export type AssessmentLLMProvider = "groq" | "gemini";
export type GeminiStructuredOutputMethod = "jsonSchema" | "functionCalling";
type StructuredSchema = z.ZodObject<z.ZodRawShape>;

const GEMINI_GENERATION_BOUNDS = new Set([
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
]);

/**
 * Gemini has a provider-side schema state limit. Keep field structure and enums,
 * while leaving length/count/range enforcement to the unchanged Zod validator.
 */
export function createGeminiGenerationSchema<T extends StructuredSchema>(
  schema: T,
): Record<string, unknown> {
  const simplify = (value: unknown): unknown => {
    if (Array.isArray(value)) return value.map(simplify);
    if (typeof value !== "object" || value === null) return value;
    const result: Record<string, unknown> = {};
    for (const [key, nested] of Object.entries(value)) {
      if (key === "$schema" || key === "$defs" || key.startsWith("$")) continue;
      if (GEMINI_GENERATION_BOUNDS.has(key)) continue;
      result[key] = simplify(nested);
    }
    return result;
  };

  return simplify(z.toJSONSchema(schema)) as Record<string, unknown>;
}

export interface StructuredProviderInvoker {
  provider: AssessmentLLMProvider;
  model: string;
  invoke: (prompt: string) => Promise<unknown>;
}

export interface StructuredOutputProviders {
  groq: () => StructuredProviderInvoker;
  gemini: () => StructuredProviderInvoker;
  wait?: (milliseconds: number) => Promise<void>;
}

export interface StructuredOutputResult<T> {
  output: T;
  provider: AssessmentLLMProvider;
  model: string;
}

export class InvalidStructuredOutputError extends Error {
  constructor(provider: AssessmentLLMProvider, cause?: unknown) {
    super(`${provider} returned output that did not match the required schema.`, { cause });
    this.name = "InvalidStructuredOutputError";
  }
}

export function createGroqStructuredInvoker<T extends StructuredSchema>(
  schema: T,
): StructuredProviderInvoker {
  const environment = getAIEnvironment();
  const modelName = environment.GROQ_MODEL;
  const model = new ChatGroq({
    apiKey: environment.GROQ_API_KEY,
    model: modelName,
    temperature: 0.2,
    timeout: GROQ_TIMEOUT_MS,
    maxRetries: 0,
  });
  const runnable = model.withStructuredOutput<z.output<T>>(schema, {
    method: "jsonSchema",
    strict: true,
  });

  return {
    provider: "groq",
    model: modelName,
    invoke: (prompt) =>
      runnable.invoke(prompt, {
        signal: AbortSignal.timeout(GROQ_TIMEOUT_MS),
      }),
  };
}

export function createGeminiStructuredInvoker<T extends StructuredSchema>(
  schema: T,
  method: GeminiStructuredOutputMethod = "jsonSchema",
  generationSchema: StructuredSchema | Record<string, unknown> = schema,
): StructuredProviderInvoker {
  const environment = getGeminiEnvironment();
  const modelName = environment.GEMINI_MODEL;
  const model = new ChatGoogle({
    apiKey: environment.GEMINI_API_KEY,
    model: modelName,
    temperature: 0.2,
    maxRetries: 0,
  });
  const runnable = model.withStructuredOutput<z.output<T>>(generationSchema, { method });

  return {
    provider: "gemini",
    model: modelName,
    invoke: (prompt) =>
      runnable.invoke(prompt, {
        signal: AbortSignal.timeout(GEMINI_TIMEOUT_MS),
      }),
  };
}

function getStatus(error: unknown): number | undefined {
  if (typeof error === "object" && error !== null) {
    if ("status" in error && typeof error.status === "number") {
      return error.status;
    }
    if ("statusCode" in error && typeof error.statusCode === "number") {
      return error.statusCode;
    }
  }
  return undefined;
}

function getErrorCode(error: unknown): string | undefined {
  if (typeof error !== "object" || error === null) return undefined;
  if ("code" in error && typeof error.code === "string") return error.code;
  if (
    "cause" in error &&
    typeof error.cause === "object" &&
    error.cause !== null &&
    "code" in error.cause &&
    typeof error.cause.code === "string"
  ) {
    return error.cause.code;
  }
  return undefined;
}

function isTransientProviderError(error: unknown): boolean {
  if (TRANSIENT_STATUSES.has(getStatus(error) ?? 0)) {
    return true;
  }
  return (
    error instanceof Error &&
    [
      "APIConnectionError",
      "APIConnectionTimeoutError",
      "TimeoutError",
      "AbortError",
    ].includes(error.name)
  ) || [
    "ECONNRESET",
    "ETIMEDOUT",
    "ENOTFOUND",
    "ECONNREFUSED",
    "EAI_AGAIN",
    "UND_ERR_CONNECT_TIMEOUT",
  ].includes(getErrorCode(error) ?? "");
}

const APPLICATION_ERROR_CODES = new Set([
  "VALIDATION_ERROR",
  "UNAUTHENTICATED",
  "FORBIDDEN",
  "NOT_FOUND",
  "CONFLICT",
  "RATE_LIMITED",
  "DEPENDENCY_UNAVAILABLE",
  "INTERNAL_ERROR",
]);

const PROVIDER_ERROR_NAMES = [
  "APIError",
  "GroqError",
  "GoogleError",
  "RequestError",
  "APIConnectionError",
  "APIConnectionTimeoutError",
  "TimeoutError",
  "AbortError",
  "OutputParserException",
  "MalformedOutputError",
];

function isProviderError(error: unknown): boolean {
  if (error instanceof InvalidStructuredOutputError) {
    return true;
  }
  if (error instanceof Error) {
    if (error.name === "AppError") return false;
    const code = getErrorCode(error);
    if (code && APPLICATION_ERROR_CODES.has(code)) return false;
    if (PROVIDER_ERROR_NAMES.includes(error.name)) return true;
  }
  if (getStatus(error) !== undefined) {
    return true;
  }
  if (error instanceof Error && getErrorCode(error)) {
    return isTransientProviderError(error);
  }
  return false;
}

function wait(milliseconds: number): Promise<void> {
  return new Promise((resolve) => setTimeout(resolve, milliseconds));
}

async function invokeAndValidate<T extends StructuredSchema>(
  invoker: StructuredProviderInvoker,
  prompt: string,
  schema: T,
  schemaName: string,
): Promise<StructuredOutputResult<z.output<T>>> {
  let raw: unknown;
  try {
    logAssessmentOperation("INFO", `${schemaName}: ${invoker.provider} provider invocation started (${invoker.model}).`);
    raw = await invoker.invoke(prompt);
    logAssessmentOperation("SUCCESS", `${schemaName}: ${invoker.provider} provider response received.`);
  } catch (error) {
    if (isZodError(error)) {
      logZodDiagnostics(error, `${schemaName} provider response`, schemaName);
      throw new InvalidStructuredOutputError(invoker.provider, error);
    }
    throw error;
  }

  const validated = schema.safeParse(raw);
  if (!validated.success) {
    logZodDiagnostics(validated.error, `${schemaName} structured output`, schemaName, undefined, raw);
    throw new InvalidStructuredOutputError(invoker.provider, validated.error);
  }
  logAssessmentOperation("SUCCESS", `${schemaName}: structured-output validation successful.`);

  return {
    output: validated.data,
    provider: invoker.provider,
    model: invoker.model,
  };
}

/**
 * Make one structured agent call with Groq first and Gemini as its fallback.
 * Application errors are deliberately allowed to escape without a provider switch.
 */
export async function invokeStructuredWithFallback<
  T extends StructuredSchema,
>(
  prompt: string,
  schema: T,
  providers?: StructuredOutputProviders,
  schemaName = "AgentOutput",
  geminiMethod: GeminiStructuredOutputMethod = "jsonSchema",
  geminiGenerationSchema?: Record<string, unknown>,
): Promise<StructuredOutputResult<z.output<T>>> {
  const activeProviders = providers ?? {
    groq: () => createGroqStructuredInvoker(schema),
    gemini: () =>
      createGeminiStructuredInvoker(schema, geminiMethod, geminiGenerationSchema),
  };
  const pause = activeProviders.wait ?? wait;
  let groqInvoker: StructuredProviderInvoker;

  try {
    groqInvoker = activeProviders.groq();
  } catch (error) {
    logProviderError(error, "groq", `${schemaName} schema setup`, schemaName, prompt);
    if (isZodError(error)) {
      logZodDiagnostics(error, `${schemaName} Groq schema setup`, schemaName);
    }
    if (!isProviderError(error)) {
      throw error;
    }
    groqInvoker = {
      provider: "groq",
      model: "unavailable",
      invoke: async () => {
        throw error;
      },
    };
  }

  let groqError: unknown;
  for (let attempt = 1; attempt <= GROQ_MAX_ATTEMPTS; attempt += 1) {
    try {
      return await invokeAndValidate(groqInvoker, prompt, schema, schemaName);
    } catch (error) {
      if (!isProviderError(error)) {
        throw error;
      }
      logProviderError(error, "groq", `${schemaName} attempt ${attempt}`, schemaName, prompt);
      groqError = error;

      if (!isTransientProviderError(error) || attempt === GROQ_MAX_ATTEMPTS) {
        break;
      }

      await pause(1_000 * 2 ** (attempt - 1));
    }
  }

  let geminiInvoker: StructuredProviderInvoker;
  try {
    geminiInvoker = activeProviders.gemini();
  } catch (error) {
    logProviderError(error, "gemini", `${schemaName} schema setup`, schemaName, prompt);
    if (isZodError(error)) {
      logZodDiagnostics(error, `${schemaName} Gemini schema setup`, schemaName);
    }
    throw error;
  }
  try {
    return await invokeAndValidate(geminiInvoker, prompt, schema, schemaName);
  } catch (geminiError) {
    logProviderError(geminiError, "gemini", `${schemaName} invocation/validation`, schemaName, prompt);
    if (!isProviderError(geminiError)) {
      throw geminiError;
    }
    throw new AggregateError(
      [groqError, geminiError],
      "Groq and Gemini could not produce a valid structured response.",
    );
  }
}
