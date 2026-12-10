import { randomUUID } from "node:crypto";

import { LangChainTracer } from "@langchain/core/tracers/tracer_langchain";
import { Client, type ClientConfig } from "langsmith";

import { classifyProviderFailure } from "@/server/assessments/llm/structured-output";

const ACTIVE_AGENTS = new Set(["LakshanOutput", "SurakshaOutput", "ShodhOutput", "NidanOutput"]);
const SAFE_PROVIDERS = new Set(["groq", "gemini"]);
const SAFE_FAILURE_CATEGORIES = new Set([
  "completion_token_exhaustion",
  "json_schema_incompatibility",
  "invalid_generated_json",
  "invalid_structured_output",
  "rate_limit",
  "provider_unavailable",
  "network_error",
  "timeout",
  "application_error",
  "unknown_provider_error",
]);
const SAFE_USAGE_KEYS = ["input_tokens", "output_tokens", "total_tokens"] as const;

/** Allow only operational metadata that cannot contain patient or prompt data. */
export function filterAssessmentTraceMetadata(metadata: Record<string, unknown>): Record<string, unknown> {
  const safe: Record<string, unknown> = {};
  for (const key of ["workflow", "traceCorrelationId", "agent", "provider", "model", "attempt", "fallback", "failureCategory"]) {
    const value = metadata[key];
    if (key === "workflow" && value === "curalink_assessment") safe[key] = value;
    if (key === "traceCorrelationId" && typeof value === "string" && /^[0-9a-f-]{36}$/i.test(value)) safe[key] = value;
    if (key === "agent" && typeof value === "string" && ACTIVE_AGENTS.has(value)) safe[key] = value;
    if (key === "provider" && typeof value === "string" && SAFE_PROVIDERS.has(value)) safe[key] = value;
    if (key === "model" && typeof value === "string" && /^[a-zA-Z0-9._:/-]{1,150}$/.test(value)) safe[key] = value;
    if (key === "attempt" && typeof value === "number" && Number.isInteger(value) && value > 0 && value <= 10) safe[key] = value;
    if (key === "fallback" && typeof value === "boolean") safe[key] = value;
    if (key === "failureCategory" && typeof value === "string" && SAFE_FAILURE_CATEGORIES.has(value)) safe[key] = value;
  }
  const usage = metadata.usage_metadata;
  if (typeof usage === "object" && usage !== null && !Array.isArray(usage)) {
    const safeUsage: Record<string, number> = {};
    for (const key of SAFE_USAGE_KEYS) {
      const value = (usage as Record<string, unknown>)[key];
      if (typeof value === "number" && Number.isFinite(value) && value >= 0) safeUsage[key] = value;
    }
    if (Object.keys(safeUsage).length) safe.usage_metadata = safeUsage;
  }
  return safe;
}

export function createSafeLangSmithClientConfig(
  apiKey: string,
  endpoint?: string,
): ClientConfig {
  return {
    apiKey,
    ...(endpoint ? { apiUrl: endpoint } : {}),
    hideInputs: true,
    hideOutputs: true,
    hideMetadata: filterAssessmentTraceMetadata,
    anonymizer: () => ({ error: "Assessment model operation failed." }),
    omitTracedRuntimeInfo: true,
    timeout_ms: 1_500,
    callerOptions: { maxRetries: 0 },
    blockOnRootRunFinalization: false,
  };
}

class DisabledAssessmentTracer extends LangChainTracer {
  ignoreLLM = true;
  ignoreChain = true;
  ignoreAgent = true;
  ignoreRetriever = true;
  ignoreCustomEvent = true;

  override getRunTreeWithTracingConfig(): ReturnType<LangChainTracer["getRunTreeWithTracingConfig"]> {
    return undefined;
  }

  override copyWithTracingConfig(): LangChainTracer {
    return this;
  }

  override updateFromRunTree(): void {}

  override async onRunCreate(): Promise<void> {}

  override async onRunUpdate(): Promise<void> {}
}

function attachSafeFailureCategory(run: Parameters<NonNullable<LangChainTracer["onRunUpdate"]>>[0]): void {
  const rawError = run.error ?? "";
  const status = rawError.match(/\b(?:http(?:\s+status)?|status(?:\s+code)?)\s*[:=]?\s*(\d{3})\b/i)?.[1];
  const category = classifyProviderFailure({
    message: rawError,
    ...(status ? { status: Number(status) } : {}),
  });
  run.extra ??= {};
  run.extra.metadata = {
    ...(run.extra.metadata ?? {}),
    failureCategory: category,
  };
}

class PrivacySafeLangSmithTracer extends LangChainTracer {
  override onLLMError(run: Parameters<NonNullable<LangChainTracer["onRunUpdate"]>>[0]): void {
    attachSafeFailureCategory(run);
  }

  override onChainError(run: Parameters<NonNullable<LangChainTracer["onRunUpdate"]>>[0]): void {
    attachSafeFailureCategory(run);
  }
}

let cachedHandler: LangChainTracer | undefined;
let unavailableWarningLogged = false;

/**
 * Returns either a privacy-filtered LangSmith tracer or a no-op handler.
 * The no-op handler also prevents LangChain from creating an ambient default
 * tracer when the host process has tracing environment variables configured.
 */
export function getAssessmentTracingConfig(): {
  callbacks: LangChainTracer[];
  runName: string;
  metadata: Record<string, string>;
  tags: string[];
} {
  if (!cachedHandler) {
    const enabled = process.env.LANGSMITH_TRACING === "true";
    const apiKey = process.env.LANGSMITH_API_KEY?.trim();
    if (enabled && apiKey) {
      try {
        const endpoint = process.env.LANGSMITH_ENDPOINT?.trim();
        const projectName = process.env.LANGSMITH_PROJECT?.trim() || "curalink-assessment";
        const client = new Client(createSafeLangSmithClientConfig(apiKey, endpoint || undefined));
        cachedHandler = new PrivacySafeLangSmithTracer({
          client,
          projectName,
          raiseError: false,
          metadata: { workflow: "curalink_assessment" },
          tags: ["curalink", "assessment"],
        });
      } catch {
        cachedHandler = new DisabledAssessmentTracer();
        if (!unavailableWarningLogged) {
          console.warn("[Assessment tracing] LangSmith initialization failed; tracing is disabled.");
          unavailableWarningLogged = true;
        }
      }
    } else {
      cachedHandler = new DisabledAssessmentTracer();
      if (enabled && !unavailableWarningLogged) {
        console.warn("[Assessment tracing] LANGSMITH_API_KEY is missing; tracing is disabled.");
        unavailableWarningLogged = true;
      }
    }
  }

  return {
    callbacks: [cachedHandler],
    runName: "curalink_assessment_workflow",
    metadata: { workflow: "curalink_assessment", traceCorrelationId: randomUUID() },
    tags: ["curalink", "assessment", "four-agent"],
  };
}

/** Reset singleton in unit tests; not used by runtime code. */
export function resetAssessmentTracingForTests(): void {
  cachedHandler = undefined;
  unavailableWarningLogged = false;
}
