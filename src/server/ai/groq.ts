import Groq from "groq-sdk";

import { logAssessmentOperation } from "@/server/ai/assessment-logger";
import { buildAssessmentPrompt } from "@/server/ai/assessment-prompt";
import {
  reportSchema,
  type AssessmentReport,
} from "@/server/ai/assessment-report";
import { getAIEnvironment } from "@/server/validation/env";
import type { IAssessment } from "@/server/models/Assessment";

const GROQ_REQUEST_TIMEOUT_MS = 25_000;
const MAX_ATTEMPTS = 3;
const TRANSIENT_STATUSES = new Set([408, 429, 500, 502, 503, 504]);

export function getGroqErrorStatus(error: unknown): number | undefined {
  if (
    typeof error === "object" &&
    error !== null &&
    "status" in error &&
    typeof error.status === "number"
  ) {
    return error.status;
  }
  return undefined;
}

export function isRetryableGroqError(error: unknown): boolean {
  if (TRANSIENT_STATUSES.has(getGroqErrorStatus(error) ?? 0)) {
    return true;
  }
  return (
    error instanceof Error &&
    ["APIConnectionError", "APIConnectionTimeoutError", "TimeoutError"].includes(
      error.name,
    )
  );
}

function errorCategory(error: unknown): string {
  const status = getGroqErrorStatus(error);
  if (status === 401 || status === 403) return "authentication";
  if (status === 404) return "unsupported model or endpoint";
  if (status === 400 || status === 422) return "invalid request or unsupported model";
  if (status === 408 || (error instanceof Error && error.name.includes("Timeout"))) {
    return "timeout";
  }
  if (status === 429) return "rate limit";
  if (status && status >= 500) return "service unavailable";
  if (status) return `HTTP ${status}`;
  if (error instanceof Error && error.name === "APIConnectionError") {
    return "connection";
  }
  return "provider configuration or request";
}

function getGroqClient(apiKey: string): Groq {
  return new Groq({
    apiKey,
    timeout: GROQ_REQUEST_TIMEOUT_MS,
    maxRetries: 0,
  });
}

function wait(ms: number): Promise<void> {
  return new Promise((resolve) => setTimeout(resolve, ms));
}

export async function generateGroqReport(
  assessment: IAssessment,
  medicalContext?: unknown,
  assessmentId?: string,
): Promise<{ report: AssessmentReport; model: string }> {
  let aiEnvironment: ReturnType<typeof getAIEnvironment>;
  try {
    aiEnvironment = getAIEnvironment();
  } catch {
    logAssessmentOperation(
      "ERROR",
      "Groq provider configuration is invalid (category: configuration).",
      assessmentId,
    );
    throw new Error("Groq provider configuration is invalid.");
  }
  const { GROQ_API_KEY: apiKey, GROQ_MODEL: model } = aiEnvironment;
  const client = getGroqClient(apiKey);
  const prompt = buildAssessmentPrompt(assessment, medicalContext);

  for (let attempt = 1; attempt <= MAX_ATTEMPTS; attempt++) {
    const startedAt = Date.now();
    logAssessmentOperation(
      "INFO",
      `Groq request started (${attempt}/${MAX_ATTEMPTS}; model ${model}).`,
      assessmentId,
    );

    let responseText: string | null | undefined;
    try {
      const completion = await client.chat.completions.create({
        model,
        messages: [{ role: "user", content: prompt }],
        response_format: { type: "json_object" },
        temperature: 0.2,
      });
      const duration = ((Date.now() - startedAt) / 1000).toFixed(2);
      logAssessmentOperation(
        "SUCCESS",
        `Groq request completed in ${duration}s (model ${model}).`,
        assessmentId,
      );
      responseText = completion.choices[0]?.message?.content?.trim();
    } catch (error) {
      const duration = ((Date.now() - startedAt) / 1000).toFixed(2);
      const category = errorCategory(error);
      const retryable = isRetryableGroqError(error);
      if (!retryable || attempt === MAX_ATTEMPTS) {
        logAssessmentOperation(
          "ERROR",
          `Groq request failed after ${duration}s (category: ${category}${retryable ? "; retries exhausted" : "; not retrying"}).`,
          assessmentId,
        );
        throw error;
      }

      const delay = 1000 * 2 ** (attempt - 1);
      logAssessmentOperation(
        "WARN",
        `Groq request failed after ${duration}s (category: ${category}); retrying (${attempt + 1}/${MAX_ATTEMPTS}) in ${delay / 1000}s.`,
        assessmentId,
      );
      await wait(delay);
      continue;
    }

    if (!responseText) {
      logAssessmentOperation(
        "ERROR",
        "Groq returned an empty response (category: empty response).",
        assessmentId,
      );
      throw new Error("Groq returned an empty response.");
    }

    let parsed: unknown;
    try {
      parsed = JSON.parse(responseText);
    } catch {
      logAssessmentOperation(
        "ERROR",
        "Groq returned malformed JSON (category: invalid JSON).",
        assessmentId,
      );
      throw new Error("Groq returned invalid JSON.");
    }

    const result = reportSchema.safeParse(parsed);
    if (!result.success) {
      logAssessmentOperation(
        "ERROR",
        "Groq response failed report validation (category: invalid report).",
        assessmentId,
      );
      throw new Error("Groq returned an invalid assessment structure.");
    }

    return { report: result.data, model };
  }

  throw new Error("Groq generation failed.");
}
