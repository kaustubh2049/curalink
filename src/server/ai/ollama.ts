import type { IAssessment } from "@/server/models/Assessment";
import { logAssessmentOperation } from "@/server/ai/assessment-logger";
import { buildAssessmentPrompt } from "@/server/ai/assessment-prompt";
import {
  reportSchema,
  type AssessmentReport,
} from "@/server/ai/assessment-report";

function ollamaContent(value: unknown): string | undefined {
  if (
    typeof value !== "object" ||
    value === null ||
    !("message" in value) ||
    typeof value.message !== "object" ||
    value.message === null ||
    !("content" in value.message) ||
    typeof value.message.content !== "string"
  ) {
    return undefined;
  }
  return value.message.content.trim();
}

export async function generateOllamaReport(
  assessment: IAssessment,
  medicalContext?: unknown,
  assessmentId?: string,
): Promise<AssessmentReport> {
  const baseUrl = (
    process.env.OLLAMA_BASE_URL?.trim() || "http://127.0.0.1:11434"
  ).replace(/\/$/, "");

  const model = process.env.OLLAMA_MODEL?.trim() || "qwen3:4b";

  const prompt = buildAssessmentPrompt(assessment, medicalContext);

  let response: Response;
  const requestStartedAt = Date.now();
  logAssessmentOperation(
    "INFO",
    `Ollama request started (local model ${model}).`,
    assessmentId,
  );

  try {
    response = await fetch(`${baseUrl}/api/chat`, {
      method: "POST",
      headers: {
        "Content-Type": "application/json",
      },
      body: JSON.stringify({
        model,
        messages: [
          {
            role: "user",
            content: prompt,
          },
        ],
        stream: false,
        format: "json",
        options: {
          temperature: 0.2,
        },
      }),
      signal: AbortSignal.timeout(180000),
    });
  } catch (error) {
    const requestDuration = ((Date.now() - requestStartedAt) / 1000).toFixed(
      2,
    );
    if (
      error instanceof Error &&
      (error.name === "TimeoutError" || error.name === "AbortError")
    ) {
      logAssessmentOperation(
        "ERROR",
        `Ollama request timed out after ${requestDuration}s.`,
        assessmentId,
      );
      throw new Error("Local Ollama request timed out.");
    }

    logAssessmentOperation(
      "ERROR",
      `Could not connect to local Ollama after ${requestDuration}s.`,
      assessmentId,
    );
    throw new Error(
      "Unable to connect to local Ollama. Check whether Ollama is running.",
    );
  }

  if (!response.ok) {
    const requestDuration = ((Date.now() - requestStartedAt) / 1000).toFixed(
      2,
    );
    logAssessmentOperation(
      "ERROR",
      `Ollama returned HTTP ${response.status} after ${requestDuration}s.`,
      assessmentId,
    );
    throw new Error(`Local Ollama returned HTTP ${response.status}.`);
  }

  logAssessmentOperation(
    "SUCCESS",
    `Ollama response received in ${((Date.now() - requestStartedAt) / 1000).toFixed(2)}s.`,
    assessmentId,
  );
  let responseBody: unknown;
  try {
    responseBody = await response.json();
  } catch {
    logAssessmentOperation(
      "ERROR",
      "Ollama returned an invalid response body.",
      assessmentId,
    );
    throw new Error("Local Ollama returned an invalid response.");
  }
  const responseText = ollamaContent(responseBody);

  if (!responseText) {
    logAssessmentOperation(
      "ERROR",
      "Ollama returned an empty response.",
      assessmentId,
    );
    throw new Error("Ollama returned an empty response.");
  }

  let parsedResponse: unknown;

  try {
    parsedResponse = JSON.parse(responseText);
  } catch {
    logAssessmentOperation("ERROR", "Ollama returned invalid JSON.", assessmentId);
    throw new Error("Ollama returned invalid JSON.");
  }

  const validation = reportSchema.safeParse(parsedResponse);

  if (!validation.success) {
    logAssessmentOperation(
      "ERROR",
      "Ollama response did not match the assessment report schema.",
      assessmentId,
    );
    throw new Error("Ollama returned an invalid assessment structure.");
  }

  return validation.data;
}
