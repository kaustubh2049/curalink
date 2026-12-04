import type { IAssessment } from "@/server/models/Assessment";

import { generateGroqReport } from "@/server/ai/groq";
import { generateOllamaReport } from "@/server/ai/ollama";
import { logAssessmentOperation } from "@/server/ai/assessment-logger";
import type { AssessmentReport } from "@/server/ai/assessment-report";

export type AIProvider = "groq" | "ollama";

export interface GeneratedAssessment {
  report: AssessmentReport;
  provider: AIProvider;
  model: string;
}

export async function generateAssessmentWithFallback(
  assessment: IAssessment,
  medicalContext?: unknown,
  assessmentId?: string,
): Promise<GeneratedAssessment> {
  const model = process.env.GROQ_MODEL?.trim() || "openai/gpt-oss-120b";
  logAssessmentOperation(
    "INFO",
    "Starting assessment generation.",
    assessmentId,
  );
  logAssessmentOperation(
    "INFO",
    `Primary provider: Groq (${model}).`,
    assessmentId,
  );

  try {
    const generated = await generateGroqReport(
      assessment,
      medicalContext,
      assessmentId,
    );
    logAssessmentOperation(
      "SUCCESS",
      `Assessment report generated using Groq (${generated.model}).`,
      assessmentId,
    );
    return {
      report: generated.report,
      provider: "groq",
      model: generated.model,
    };
  } catch {
    logAssessmentOperation("WARN", "Groq failed; using local Ollama fallback.", assessmentId);
  }

  const ollamaModel = process.env.OLLAMA_MODEL?.trim() || "qwen3:4b";
  logAssessmentOperation("WARN", "Switching to local Ollama fallback.", assessmentId);
  logAssessmentOperation(
    "INFO",
    `Local model: ${ollamaModel}.`,
    assessmentId,
  );

  try {
    const report = await generateOllamaReport(
      assessment,
      medicalContext,
      assessmentId,
    );
    logAssessmentOperation(
      "SUCCESS",
      `Assessment report generated using Ollama (${ollamaModel}).`,
      assessmentId,
    );
    return {
      report,
      provider: "ollama",
      model: ollamaModel,
    };
  } catch {
    logAssessmentOperation("ERROR", "Ollama fallback failed.", assessmentId);
    throw new Error("Both AI providers failed to generate a valid report.");
  }
}
