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
const MAX_GROQ_RETRY_WAIT_MS = 15_000;
const MAX_GROQ_COOLDOWN_MS = 5 * 60_000;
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
const GROQ_GENERATION_CONSTRAINTS = new Set([
  ...GEMINI_GENERATION_BOUNDS,
  "default",
]);

/**
 * Groq strict mode requires every property to be required and every object to
 * disallow additional properties. Zod remains the authoritative validator;
 * provider-only bounds are omitted and enforced after generation instead.
 */
export function createGroqGenerationSchema<T extends StructuredSchema>(
  schema: T,
): Record<string, unknown> {
  const rootSchema = z.toJSONSchema(schema);
  const dereference = (reference: string): unknown => {
    if (!reference.startsWith("#/")) {
      throw new Error("Groq structured output does not support external schema references.");
    }
    return reference
      .slice(2)
      .split("/")
      .map((part) => part.replace(/~1/g, "/").replace(/~0/g, "~"))
      .reduce<unknown>((current, part) => {
        if (typeof current !== "object" || current === null || !(part in current)) {
          throw new Error("Groq structured output schema contains an unresolved reference.");
        }
        return (current as Record<string, unknown>)[part];
      }, rootSchema);
  };
  const normalize = (value: unknown, references = new Set<string>()): unknown => {
    if (Array.isArray(value)) return value.map((item) => normalize(item, references));
    if (typeof value !== "object" || value === null) return value;
    const record = value as Record<string, unknown>;
    if (typeof record.$ref === "string") {
      if (references.has(record.$ref)) {
        throw new Error("Groq structured output does not support recursive schema references.");
      }
      const target = dereference(record.$ref);
      if (typeof target !== "object" || target === null || Array.isArray(target)) {
        throw new Error("Groq structured output reference must resolve to a schema object.");
      }
      const siblings = Object.fromEntries(
        Object.entries(record).filter(([key]) => key !== "$ref"),
      );
      return normalize(
        { ...(target as Record<string, unknown>), ...siblings },
        new Set([...references, record.$ref]),
      );
    }
    const result: Record<string, unknown> = {};
    for (const [key, nested] of Object.entries(record)) {
      if (key === "$schema" || key === "$defs" || key.startsWith("$")) continue;
      if (GROQ_GENERATION_CONSTRAINTS.has(key)) continue;
      if (key !== "const") result[key] = normalize(nested, references);
    }
    if (Object.prototype.hasOwnProperty.call(record, "const")) {
      result.enum = [record.const];
    }
    if (
      record.type === "object" &&
      typeof record.properties === "object" &&
      record.properties !== null &&
      !Array.isArray(record.properties)
    ) {
      const properties = result.properties as Record<string, unknown>;
      const originalRequired = new Set(
        Array.isArray(record.required)
          ? record.required.filter((item): item is string => typeof item === "string")
          : [],
      );
      for (const [key, propertySchema] of Object.entries(properties)) {
        if (!originalRequired.has(key)) {
          properties[key] = makeNullable(propertySchema);
        }
      }
      result.required = Object.keys(properties);
      result.additionalProperties = false;
    }
    return result;
  };

  return normalize(rootSchema) as Record<string, unknown>;
}

function makeNullable(value: unknown): unknown {
  if (typeof value !== "object" || value === null || Array.isArray(value)) {
    return { anyOf: [value, { type: "null" }] };
  }
  const schema = value as Record<string, unknown>;
  if (isSchemaNullable(schema)) return schema;
  if (Array.isArray(schema.enum)) {
    return { anyOf: [schema, { type: "null" }] };
  }
  if (Array.isArray(schema.anyOf)) {
    return { ...schema, anyOf: [...schema.anyOf, { type: "null" }] };
  }
  if (Array.isArray(schema.type)) {
    return { ...schema, type: [...new Set([...schema.type, "null"])] };
  }
  if (typeof schema.type === "string") {
    return { ...schema, type: [schema.type, "null"] };
  }
  return { anyOf: [schema, { type: "null" }] };
}

function isSchemaNullable(schema: Record<string, unknown>): boolean {
  if (Array.isArray(schema.type) && schema.type.includes("null")) return true;
  if (Array.isArray(schema.enum) && schema.enum.includes(null)) return true;
  return (
    Array.isArray(schema.anyOf) &&
    schema.anyOf.some(
      (branch) =>
        typeof branch === "object" &&
        branch !== null &&
        !Array.isArray(branch) &&
        (branch as Record<string, unknown>).type === "null",
    )
  );
}

function removeProviderOptionalNulls(value: unknown, schema: unknown): unknown {
  if (Array.isArray(value)) {
    if (
      typeof schema === "object" &&
      schema !== null &&
      !Array.isArray(schema) &&
      typeof (schema as Record<string, unknown>).items === "object"
    ) {
      const itemSchema = (schema as Record<string, unknown>).items;
      return value.map((item) => removeProviderOptionalNulls(item, itemSchema));
    }
    return value;
  }
  if (typeof value !== "object" || value === null) {
    return value;
  }
  if (typeof schema !== "object" || schema === null || Array.isArray(schema)) {
    return value;
  }
  const schemaRecord = schema as Record<string, unknown>;
  const properties = schemaRecord.properties;
  if (typeof properties !== "object" || properties === null || Array.isArray(properties)) {
    return value;
  }

  const result = { ...(value as Record<string, unknown>) };
  const required = new Set(
    Array.isArray(schemaRecord.required)
      ? schemaRecord.required.filter((item): item is string => typeof item === "string")
      : [],
  );
  for (const [key, propertySchema] of Object.entries(properties)) {
    if (!Object.prototype.hasOwnProperty.call(result, key)) continue;
    if (
      !required.has(key) &&
      result[key] === null &&
      !(
        typeof propertySchema === "object" &&
        propertySchema !== null &&
        !Array.isArray(propertySchema) &&
        isSchemaNullable(propertySchema as Record<string, unknown>)
      )
    ) {
      delete result[key];
      continue;
    }
    result[key] = removeProviderOptionalNulls(result[key], propertySchema);
  }
  return result;
}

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
  maxCompletionTokens?: number;
  invoke: (prompt: string, trace?: ProviderInvocationTrace) => Promise<unknown>;
}

export interface ProviderInvocationTrace {
  attempt: number;
  fallback?: boolean;
}

export interface StructuredOutputProviders {
  groq: () => StructuredProviderInvoker;
  gemini: () => StructuredProviderInvoker;
  wait?: (milliseconds: number) => Promise<void>;
  cooldown?: GroqCooldownController;
}

export interface GroqCooldownController {
  remainingMs(): number;
  start(milliseconds: number): void;
}

let groqCooldownUntil = 0;
const processGroqCooldown: GroqCooldownController = {
  remainingMs: () => Math.max(0, groqCooldownUntil - Date.now()),
  start: (milliseconds) => {
    groqCooldownUntil = Math.max(
      groqCooldownUntil,
      Date.now() + Math.min(Math.max(0, milliseconds), MAX_GROQ_COOLDOWN_MS),
    );
  },
};

export interface StructuredOutputResult<T> {
  agent: string;
  output: T;
  provider: AssessmentLLMProvider;
  model: string;
  latencyMs: number;
  retryCount: number;
  tokenUsage?: TokenUsage;
}

export interface TokenUsage {
  inputTokens: number;
  outputTokens: number;
  totalTokens: number;
}

export type ProviderFailureCategory =
  | "completion_token_exhaustion"
  | "json_schema_incompatibility"
  | "invalid_generated_json"
  | "invalid_structured_output"
  | "rate_limit"
  | "provider_unavailable"
  | "network_error"
  | "timeout"
  | "application_error"
  | "unknown_provider_error";

function errorFields(
  error: unknown,
  depth = 0,
): { status?: number; code?: string; name?: string; message?: string } {
  if (depth > 5 || typeof error !== "object" || error === null) return {};
  const record = error as Record<string, unknown>;
  const cause = record.cause;
  const causeFields = cause !== error ? errorFields(cause, depth + 1) : {};
  return {
    status: typeof record.status === "number"
      ? record.status
      : typeof record.statusCode === "number"
        ? record.statusCode
        : causeFields.status,
    code: typeof record.code === "string" ? record.code : causeFields.code,
    name: error instanceof Error ? error.name : causeFields.name,
    message: [typeof record.message === "string" ? record.message : "", causeFields.message ?? ""]
      .filter(Boolean)
      .join(" "),
  };
}

/** Classifies safe operational failure metadata; never includes patient input. */
export function classifyProviderFailure(error: unknown): ProviderFailureCategory {
  const { status, code = "", name = "", message = "" } = errorFields(error);
  const combined = `${code} ${message}`.toLowerCase();
  if (/max(?:imum)? completion tokens?|completion.token (?:limit|exhaust)|finish_reason.{0,12}length/.test(combined)) {
    return "completion_token_exhaustion";
  }
  if (status === 429 || /rate.?limit|too many requests/.test(combined)) return "rate_limit";
  if (/json.?schema.{0,30}(invalid|unsupported|incompatib)|(?:invalid|unsupported).{0,30}json.?schema/.test(combined)) {
    return "json_schema_incompatibility";
  }
  if (
    name === "InvalidStructuredOutputError" ||
    /json_validate_failed|invalid json|malformed json|did not match the required schema/.test(combined)
  ) {
    return /json_validate_failed|invalid json|malformed json/.test(combined)
      ? "invalid_generated_json"
      : "invalid_structured_output";
  }
  if (name.includes("Timeout") || name === "AbortError" || status === 408) return "timeout";
  if ([500, 502, 503, 504].includes(status ?? 0)) return "provider_unavailable";
  if (name.includes("Connection") || /^(?:ECONN|ETIMEDOUT|ENOTFOUND|EAI_AGAIN|UND_ERR)/.test(code)) {
    return "network_error";
  }
  if (name === "AppError" || APPLICATION_ERROR_CODES.has(code)) return "application_error";
  return "unknown_provider_error";
}

const STRUCTURED_PROVIDER_RESPONSE = Symbol("curalink.structured-provider-response");

interface StructuredProviderResponse {
  [STRUCTURED_PROVIDER_RESPONSE]: true;
  output: unknown;
  tokenUsage?: TokenUsage;
  truncated?: boolean;
}

function numericTokenUsage(value: unknown): TokenUsage | undefined {
  if (typeof value !== "object" || value === null) return undefined;
  const record = value as Record<string, unknown>;
  const inputValue = record.input_tokens ?? record.promptTokens ?? record.inputTokens;
  const outputValue = record.output_tokens ?? record.completionTokens ?? record.outputTokens;
  const inputTokens = typeof inputValue === "number" ? inputValue : undefined;
  const outputTokens = typeof outputValue === "number" ? outputValue : undefined;
  const totalTokens = typeof record.total_tokens === "number"
    ? record.total_tokens
    : inputTokens !== undefined && outputTokens !== undefined
      ? inputTokens + outputTokens
      : undefined;
  if (
    inputTokens === undefined || outputTokens === undefined || totalTokens === undefined ||
    ![inputTokens, outputTokens, totalTokens].every((count) => Number.isSafeInteger(count) && count >= 0)
  ) return undefined;
  return { inputTokens, outputTokens, totalTokens };
}

function asStructuredProviderResponse(value: unknown): StructuredProviderResponse | undefined {
  if (typeof value !== "object" || value === null || !(STRUCTURED_PROVIDER_RESPONSE in value)) {
    return undefined;
  }
  return value as StructuredProviderResponse;
}

export class InvalidStructuredOutputError extends Error {
  constructor(provider: AssessmentLLMProvider, cause?: unknown) {
    super(`${provider} returned output that did not match the required schema.`, { cause });
    this.name = "InvalidStructuredOutputError";
  }
}

export type AssessmentAgentName = "lakshan" | "shodh" | "suraksha" | "nidan";

function maxTokensForAgent(environment: ReturnType<typeof getAIEnvironment>, agent: AssessmentAgentName) {
  const limits: Record<AssessmentAgentName, number> = {
    lakshan: environment.GROQ_MAX_TOKENS_LAKSHAN,
    shodh: environment.GROQ_MAX_TOKENS_SHODH,
    suraksha: environment.GROQ_MAX_TOKENS_SURAKSHA,
    nidan: environment.GROQ_MAX_TOKENS_NIDAN,
  };
  return limits[agent];
}

function assessmentAgentName(schemaName: string): AssessmentAgentName | undefined {
  const value = schemaName.toLowerCase();
  if (value.startsWith("lakshan")) return "lakshan";
  if (value.startsWith("shodh")) return "shodh";
  if (value.startsWith("suraksha")) return "suraksha";
  if (value.startsWith("nidan")) return "nidan";
  return undefined;
}

export function createGroqStructuredInvoker<T extends StructuredSchema>(
  schema: T,
  agentName?: AssessmentAgentName,
): StructuredProviderInvoker {
  const environment = getAIEnvironment();
  const modelName = environment.GROQ_MODEL;
  const maxCompletionTokens = agentName ? maxTokensForAgent(environment, agentName) : undefined;
  const model = new ChatGroq({
    apiKey: environment.GROQ_API_KEY,
    model: modelName,
    temperature: 0.2,
    ...(maxCompletionTokens === undefined ? {} : { maxTokens: maxCompletionTokens }),
    timeout: GROQ_TIMEOUT_MS,
    maxRetries: 0,
  });
  const runnable = model.withStructuredOutput<z.output<T>>(createGroqGenerationSchema(schema), {
    method: "jsonSchema",
    strict: true,
    includeRaw: true,
  });

  return {
    provider: "groq",
    model: modelName,
    ...(maxCompletionTokens === undefined ? {} : { maxCompletionTokens }),
    invoke: async (prompt, trace = { attempt: 1 }) => {
      const response = await runnable.invoke(prompt, {
        signal: AbortSignal.timeout(GROQ_TIMEOUT_MS),
        runName: `${agentName ?? "assessment"}_groq_attempt_${trace.attempt}`,
        metadata: {
          ...(agentName ? { agent: `${agentName[0].toUpperCase()}${agentName.slice(1)}Output` } : {}),
          provider: "groq",
          model: modelName,
          attempt: trace.attempt,
          fallback: false,
        },
        tags: ["assessment-agent", "groq", ...(agentName ? [agentName] : [])],
      });
      const raw = response.raw as unknown as Record<string, unknown>;
      const metadata = typeof raw.response_metadata === "object" && raw.response_metadata !== null
        ? raw.response_metadata as Record<string, unknown>
        : {};
      const usage = numericTokenUsage(raw.usage_metadata) ?? numericTokenUsage(metadata.usage) ?? numericTokenUsage(metadata.tokenUsage);
      const truncated = metadata.finish_reason === "length" || metadata.finishReason === "length";
      return {
        [STRUCTURED_PROVIDER_RESPONSE]: true as const,
        output: response.parsed,
        ...(usage ? { tokenUsage: usage } : {}),
        ...(truncated ? { truncated: true } : {}),
      } satisfies StructuredProviderResponse;
    },
  };
}

export function createGeminiStructuredInvoker<T extends StructuredSchema>(
  schema: T,
  method: GeminiStructuredOutputMethod = "jsonSchema",
  generationSchema: StructuredSchema | Record<string, unknown> = schema,
  agentName?: AssessmentAgentName,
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
    invoke: (prompt, trace = { attempt: 1 }) =>
      runnable.invoke(prompt, {
        signal: AbortSignal.timeout(GEMINI_TIMEOUT_MS),
        runName: `${agentName ?? "assessment"}_gemini_fallback_attempt_${trace.attempt}`,
        metadata: {
          ...(agentName ? { agent: `${agentName[0].toUpperCase()}${agentName.slice(1)}Output` } : {}),
          provider: "gemini",
          model: modelName,
          attempt: trace.attempt,
          fallback: trace.fallback ?? true,
        },
        tags: ["assessment-agent", "gemini", "fallback", ...(agentName ? [agentName] : [])],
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

function errorHeaders(error: unknown, depth = 0): unknown[] {
  if (depth > 3 || typeof error !== "object" || error === null) return [];
  const record = error as Record<string, unknown>;
  const response = typeof record.response === "object" && record.response !== null
    ? record.response as Record<string, unknown>
    : undefined;
  const cause = "cause" in record ? record.cause : undefined;
  return [record.headers, response?.headers, ...errorHeaders(cause, depth + 1)];
}

function readHeader(headers: unknown, name: string): string | undefined {
  if (typeof headers !== "object" || headers === null) return undefined;
  const get = (headers as { get?: (key: string) => unknown }).get;
  if (typeof get === "function") {
    const value = get.call(headers, name);
    return typeof value === "string" ? value : undefined;
  }
  const entry = Object.entries(headers as Record<string, unknown>)
    .find(([key]) => key.toLowerCase() === name.toLowerCase());
  return typeof entry?.[1] === "string" ? entry[1] : undefined;
}

function parseDelayValue(value: string, defaultUnit: "seconds" | "milliseconds"): number | undefined {
  const trimmed = value.trim();
  if (!trimmed) return undefined;
  const numeric = Number(trimmed);
  if (Number.isFinite(numeric)) {
    return Math.max(0, numeric * (defaultUnit === "seconds" ? 1000 : 1));
  }
  const parts = [...trimmed.matchAll(/(\d+(?:\.\d+)?)\s*(milliseconds?|msecs?|ms|seconds?|secs?|s|minutes?|mins?|m)/gi)];
  if (parts.length) {
    return parts.reduce((total, match) => {
      const amount = Number(match[1]);
      const unit = match[2].toLowerCase();
      const multiplier = /^(?:m|mins?|minutes?)$/.test(unit)
        ? 60_000
        : /^(?:ms|msecs?|milliseconds?)$/.test(unit)
          ? 1
          : 1_000;
      return total + amount * multiplier;
    }, 0);
  }
  const date = Date.parse(trimmed);
  return Number.isNaN(date) ? undefined : Math.max(0, date - Date.now());
}

function suggestedGroqRetryDelayMs(error: unknown): number | undefined {
  for (const headers of errorHeaders(error)) {
    const milliseconds = readHeader(headers, "retry-after-ms");
    if (milliseconds) return parseDelayValue(milliseconds, "milliseconds");
    const retryAfter = readHeader(headers, "retry-after");
    if (retryAfter) return parseDelayValue(retryAfter, "seconds");
    const reset = readHeader(headers, "x-ratelimit-reset-tokens");
    if (reset) return parseDelayValue(reset, "seconds");
  }
  if (error instanceof Error) {
    const match = error.message.match(/try again in\s+([\d.]+\s*(?:ms|s|seconds?))/i);
    if (match) return parseDelayValue(match[1], "seconds");
  }
  return undefined;
}

function exponentialBackoffMs(attempt: number): number {
  const exponential = Math.min(8_000, 1_000 * 2 ** (attempt - 1));
  const jittered = exponential * (0.8 + Math.random() * 0.4);
  return Math.round(Math.min(jittered, MAX_GROQ_RETRY_WAIT_MS));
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
  trace: ProviderInvocationTrace = { attempt: 1 },
): Promise<{ output: z.output<T>; latencyMs: number; tokenUsage?: TokenUsage }> {
  let raw: unknown;
  const startedAt = Date.now();
  try {
    const completionBudget = invoker.maxCompletionTokens === undefined
      ? ""
      : ` [maxCompletionTokens:${invoker.maxCompletionTokens}]`;
    logAssessmentOperation("INFO", `${schemaName}: ${invoker.provider} provider invocation started (${invoker.model})${completionBudget}.`);
    raw = await invoker.invoke(prompt, trace);
    logAssessmentOperation("SUCCESS", `${schemaName}: ${invoker.provider} provider response received.`);
  } catch (error) {
    if (isZodError(error)) {
      logZodDiagnostics(error, `${schemaName} provider response`, schemaName);
      throw new InvalidStructuredOutputError(invoker.provider, error);
    }
    throw error;
  }

  const latencyMs = Date.now() - startedAt;
  const providerResponse = asStructuredProviderResponse(raw);
  if (providerResponse?.truncated) {
    throw new InvalidStructuredOutputError(invoker.provider, new Error("Provider output reached its completion-token limit."));
  }
  const candidate = providerResponse
    ? invoker.provider === "groq"
      ? removeProviderOptionalNulls(providerResponse.output, z.toJSONSchema(schema))
      : providerResponse.output
    : raw;
  const validated = schema.safeParse(candidate);
  if (!validated.success) {
    logZodDiagnostics(validated.error, `${schemaName} structured output`, schemaName, undefined, candidate);
    throw new InvalidStructuredOutputError(invoker.provider, validated.error);
  }
  logAssessmentOperation("SUCCESS", `${schemaName}: structured-output validation successful.`);

  return {
    output: validated.data,
    latencyMs,
    ...(providerResponse?.tokenUsage ? { tokenUsage: providerResponse.tokenUsage } : {}),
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
    groq: () => createGroqStructuredInvoker(schema, assessmentAgentName(schemaName)),
    gemini: () =>
      createGeminiStructuredInvoker(
        schema,
        geminiMethod,
        geminiGenerationSchema,
        assessmentAgentName(schemaName),
      ),
  };
  const pause = activeProviders.wait ?? wait;
  const cooldown = activeProviders.cooldown ?? processGroqCooldown;
  const startedAt = Date.now();
  let groqError: unknown;
  let groqAttempts = 0;
  let groqInvoker: StructuredProviderInvoker = {
    provider: "groq",
    model: "quota-cooldown",
    invoke: async () => { throw new Error("Groq is in quota cooldown."); },
  };
  let skipGroq = cooldown.remainingMs() > 0;
  if (skipGroq) {
    logAssessmentOperation("WARN", `Groq attempt skipped [agent:${schemaName}] [status:cooldown] [remainingMs:${Math.ceil(cooldown.remainingMs())}]`);
    groqError = new Error("Groq quota cooldown is active.");
  } else {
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
      groqError = error;
      skipGroq = true;
      groqInvoker = {
        provider: "groq",
        model: "unavailable",
        invoke: async () => { throw error; },
      };
    }
  }

  if (!skipGroq) {
    for (let attempt = 1; attempt <= GROQ_MAX_ATTEMPTS; attempt += 1) {
      groqAttempts = attempt;
      try {
        const result = await invokeAndValidate(groqInvoker, prompt, schema, schemaName, { attempt });
        const completionBudget = groqInvoker.maxCompletionTokens === undefined
          ? ""
          : ` [maxCompletionTokens:${groqInvoker.maxCompletionTokens}]`;
        logAssessmentOperation("SUCCESS", `Agent call completed [agent:${schemaName}] [provider:groq] [model:${groqInvoker.model}] [status:completed]${completionBudget} [latencyMs:${Date.now() - startedAt}] [retryCount:${attempt - 1}]${result.tokenUsage ? ` [inputTokens:${result.tokenUsage.inputTokens}] [outputTokens:${result.tokenUsage.outputTokens}] [totalTokens:${result.tokenUsage.totalTokens}]` : " [tokenUsage:unavailable]"}`);
        return {
          ...result,
          agent: schemaName,
          provider: "groq",
          model: groqInvoker.model,
          latencyMs: Date.now() - startedAt,
          retryCount: attempt - 1,
        };
      } catch (error) {
        if (!isProviderError(error)) {
          throw error;
        }
        logProviderError(error, "groq", `${schemaName} attempt ${attempt}`, schemaName, prompt);
        const completionBudget = groqInvoker.maxCompletionTokens === undefined
          ? ""
          : ` [maxCompletionTokens:${groqInvoker.maxCompletionTokens}]`;
        const failureCategory = classifyProviderFailure(error);
        logAssessmentOperation("WARN", `Agent call failed [agent:${schemaName}] [provider:groq] [model:${groqInvoker.model}] [status:failed] [failureCategory:${failureCategory}]${completionBudget} [latencyMs:${Date.now() - startedAt}] [retryCount:${attempt - 1}]`);
        groqError = error;

        if (!isTransientProviderError(error) || attempt === GROQ_MAX_ATTEMPTS) {
          if (getStatus(error) === 429) {
            cooldown.start(suggestedGroqRetryDelayMs(error) ?? MAX_GROQ_RETRY_WAIT_MS);
          }
          break;
        }

        const retryAfterMs = getStatus(error) === 429
          ? suggestedGroqRetryDelayMs(error)
          : undefined;
        if (getStatus(error) === 429) {
          cooldown.start(retryAfterMs ?? MAX_GROQ_RETRY_WAIT_MS);
          if (retryAfterMs === undefined || retryAfterMs > MAX_GROQ_RETRY_WAIT_MS) {
            const retryAfterDiagnostic = retryAfterMs === undefined
              ? "unavailable"
              : Math.ceil(retryAfterMs);
            logAssessmentOperation("WARN", `Groq rate limit cooldown exceeds inline retry budget [agent:${schemaName}] [retryAfterMs:${retryAfterDiagnostic}]; using Gemini fallback.`);
            break;
          }
          await pause(Math.ceil(retryAfterMs));
        } else {
          await pause(exponentialBackoffMs(attempt));
        }
      }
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
    const result = await invokeAndValidate(geminiInvoker, prompt, schema, schemaName, {
      attempt: groqAttempts + 1,
      fallback: true,
    });
    logAssessmentOperation("SUCCESS", `Agent call completed [agent:${schemaName}] [provider:gemini] [model:${geminiInvoker.model}] [status:completed] [latencyMs:${Date.now() - startedAt}] [retryCount:${Math.max(0, groqAttempts - 1)}]${result.tokenUsage ? ` [inputTokens:${result.tokenUsage.inputTokens}] [outputTokens:${result.tokenUsage.outputTokens}] [totalTokens:${result.tokenUsage.totalTokens}]` : " [tokenUsage:unavailable]"}`);
    return {
      ...result,
      agent: schemaName,
      provider: "gemini",
      model: geminiInvoker.model,
      latencyMs: Date.now() - startedAt,
      retryCount: Math.max(0, groqAttempts - 1),
    };
  } catch (geminiError) {
    logAssessmentOperation("ERROR", `Agent call failed [agent:${schemaName}] [provider:gemini] [model:${geminiInvoker.model}] [status:failed] [latencyMs:${Date.now() - startedAt}] [retryCount:${Math.max(0, groqAttempts - 1)}]`);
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
