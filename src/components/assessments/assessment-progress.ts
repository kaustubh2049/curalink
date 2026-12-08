import type { AssessmentAgentRun, AssessmentReport, AssessmentStatus } from "@/lib/api";

export const ASSESSMENT_PROGRESS_STAGES = [
  {
    id: "bhasha",
    name: "Bhasha",
    title: "Language processing",
    description: "Understanding your language and preparing your symptoms.",
    icon: "Aa",
  },
  {
    id: "lakshan",
    name: "Lakshan",
    title: "Symptom analysis",
    description: "Organizing the symptoms and details you shared.",
    icon: "✳",
  },
  {
    id: "suraksha",
    name: "Suraksha",
    title: "Risk assessment",
    description: "Checking urgency, warning signs, and relevant context.",
    icon: "♡",
  },
  {
    id: "shodh",
    name: "Shodh",
    title: "Medical research",
    description: "Checking relevant medical literature when appropriate.",
    icon: "⌕",
  },
  {
    id: "nidan",
    name: "Nidan",
    title: "Final assessment",
    description: "Bringing the validated findings into your report.",
    icon: "✓",
  },
] as const;

export type AssessmentProgressStage = (typeof ASSESSMENT_PROGRESS_STAGES)[number];
export type AssessmentProgressState = "pending" | "active" | "completed" | "skipped";

export interface AssessmentProgressItem {
  stage: AssessmentProgressStage;
  state: AssessmentProgressState;
  detail?: string;
}

export function getAssessmentProgress(
  status: AssessmentStatus,
  createdAt: string,
  agentRuns: AssessmentAgentRun[] = [],
  researchStatus?: AssessmentReport["researchStatus"],
  processingStartedAt?: string,
  now = Date.now(),
): AssessmentProgressItem[] {
  if (status === "failed") return [];

  if (status === "completed") {
    const shodh = agentRuns.find((run) => run.stage === "shodh");
    const shodhSkipped = shodh?.status === "skipped" || researchStatus === "skipped";
    return ASSESSMENT_PROGRESS_STAGES.map((stage) =>
      stage.id === "shodh" && shodhSkipped
        ? { stage, state: "skipped", detail: "Not required" }
        : stage.id === "shodh" && shodh?.status === "unavailable"
          ? { stage, state: "completed", detail: "Sources unavailable" }
        : { stage, state: "completed" },
    );
  }

  // This is a visual estimate only. A step never marks the assessment complete;
  // the saved MongoDB status and report remain authoritative.
  const animationStartedAt = status === "processing" && processingStartedAt
    ? processingStartedAt
    : createdAt;
  const elapsedMs = Math.max(0, now - Date.parse(animationStartedAt));
  const activeIndex = status === "pending"
    ? 0
    : Math.min(ASSESSMENT_PROGRESS_STAGES.length - 1, Math.floor(elapsedMs / 9_000));
  return ASSESSMENT_PROGRESS_STAGES.map((stage, index) => ({
    stage,
    state: index < activeIndex ? "completed" : index === activeIndex ? "active" : "pending",
  }));
}
