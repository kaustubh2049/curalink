import type { IAssessment } from "@/server/models/Assessment";

import { logAssessmentOperation } from "@/server/ai/assessment-logger";
import type { AssessmentReport } from "@/server/ai/assessment-report";
import { runAssessmentGraph } from "@/server/assessments/graph/assessment";
import type { AgentRun } from "@/server/assessments/agents/contracts";
import type { AssessmentLLMProvider } from "@/server/assessments/llm/structured-output";

export interface GeneratedAssessment {
  report: AssessmentReport;
  provider: AssessmentLLMProvider;
  model: string;
  agentRuns: AgentRun[];
}

/** Runs all five assessment stages through the LangGraph workflow. */
export async function generateAssessmentWithFallback(
  assessment: IAssessment,
  medicalContext?: unknown,
  assessmentId?: string,
): Promise<GeneratedAssessment> {
  logAssessmentOperation(
    "INFO",
    "Starting structured assessment generation (Groq primary, Gemini fallback).",
    assessmentId,
  );

  const generated = await runAssessmentGraph({
    assessmentId: assessmentId ?? "assessment-without-persisted-id",
    symptoms: assessment.symptoms,
    inputLanguage: assessment.inputLanguage,
    preferredLanguage: assessment.preferredLanguage,
    medicalContext,
  });
  const finalRun = generated.agentRuns.find((run) => run.stage === "nidan");
  if (!finalRun || (finalRun.provider !== "groq" && finalRun.provider !== "gemini")) {
    throw new Error("The final assessment stage did not record an AI provider.");
  }

  logAssessmentOperation(
    "SUCCESS",
    `Five-stage assessment report generated using ${finalRun.provider} (${finalRun.model}).`,
    assessmentId,
  );

  return {
    report: generated.report,
    provider: finalRun.provider,
    model: finalRun.model,
    agentRuns: generated.agentRuns,
  };
}
