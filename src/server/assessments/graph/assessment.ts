import { END, START, StateGraph, StateSchema } from "@langchain/langgraph";
import { z } from "zod";

import { logAssessmentOperation } from "@/server/ai/assessment-logger";
import { reportSchema } from "@/server/ai/assessment-report";
import {
  agentRunSchema,
  assessmentLanguageSchema,
  bhashaOutputSchema,
  lakshanOutputSchema,
  medicalContextSchema,
  shodhOutputSchema,
  surakshaOutputSchema,
  symptomPayloadSchema,
  type AgentRun,
  type MedicalContext,
} from "@/server/assessments/agents/contracts";
import { runBhashaAgent } from "@/server/assessments/agents/bhasha";
import { runLakshanAgent } from "@/server/assessments/agents/lakshan";
import { runNidanAgent } from "@/server/assessments/agents/nidan";
import { runShodhAgent } from "@/server/assessments/agents/shodh";
import { runSurakshaAgent } from "@/server/assessments/agents/suraksha";
import type { IAssessment } from "@/server/models/Assessment";
import { isZodError, logZodDiagnostics } from "@/server/assessments/diagnostics";

const AssessmentGraphState = new StateSchema({
  assessmentId: z.string(),
  symptoms: symptomPayloadSchema,
  inputLanguage: assessmentLanguageSchema,
  preferredLanguage: assessmentLanguageSchema,
  medicalContext: medicalContextSchema,
  bhasha: z.optional(bhashaOutputSchema),
  lakshan: z.optional(lakshanOutputSchema),
  suraksha: z.optional(surakshaOutputSchema),
  shodh: z.optional(shodhOutputSchema),
  finalReport: z.optional(reportSchema),
  agentRuns: z.array(agentRunSchema).default([]),
});

function required<T>(value: T | undefined, stage: string): T {
  if (value === undefined) throw new Error(`Required validated stage missing: ${stage}.`);
  return value;
}

function appendRun(runs: AgentRun[], run: AgentRun): AgentRun[] {
  return [...runs, run];
}

function createAssessmentGraph(
  setActiveStage: (stage: string) => void,
  assessmentId: string,
) {
  return new StateGraph(AssessmentGraphState)
    .addNode("bhasha_agent", async (state) => {
      logAssessmentOperation("SUCCESS", "LangGraph initial state validation successful.", assessmentId);
      setActiveStage("Bhasha");
      logAssessmentOperation("INFO", "Bhasha invocation started.", assessmentId);
      const result = await runBhashaAgent({
        symptoms: state.symptoms,
        inputLanguage: state.inputLanguage,
      });
      logAssessmentOperation("SUCCESS", "Bhasha output validated.", assessmentId);
      return { bhasha: result.output, agentRuns: appendRun(state.agentRuns, result.run) };
    })
    .addNode("lakshan_agent", async (state) => {
      setActiveStage("Lakshan");
      logAssessmentOperation("INFO", "Lakshan invocation started.", assessmentId);
      const result = await runLakshanAgent({
        symptoms: state.symptoms,
        bhasha: required(state.bhasha, "Bhasha"),
        medicalContext: state.medicalContext,
      });
      logAssessmentOperation("SUCCESS", "Lakshan output validated.", assessmentId);
      return { lakshan: result.output, agentRuns: appendRun(state.agentRuns, result.run) };
    })
    .addNode("suraksha_agent", async (state) => {
      setActiveStage("Suraksha");
      logAssessmentOperation("INFO", "Suraksha invocation started.", assessmentId);
      const result = await runSurakshaAgent({
        symptoms: state.symptoms,
        bhasha: required(state.bhasha, "Bhasha"),
        lakshan: required(state.lakshan, "Lakshan"),
        medicalContext: state.medicalContext,
        preferredLanguage: state.preferredLanguage,
      });
      logAssessmentOperation("SUCCESS", "Suraksha output validated.", assessmentId);
      return { suraksha: result.output, agentRuns: appendRun(state.agentRuns, result.run) };
    })
    .addNode("shodh_agent", async (state) => {
      setActiveStage("Shodh");
      logAssessmentOperation("INFO", "Shodh invocation started.", assessmentId);
      const result = await runShodhAgent(required(state.lakshan, "Lakshan"));
      logAssessmentOperation("SUCCESS", "Shodh output validated.", assessmentId);
      return { shodh: result.output, agentRuns: appendRun(state.agentRuns, result.run) };
    })
    .addNode("skip_shodh_agent", (state) => {
      setActiveStage("Shodh skipped");
      const output = shodhOutputSchema.parse({
        status: "skipped",
        query: "",
        evidenceSummary: "Literature retrieval was skipped because Suraksha identified urgent or emergency risk.",
        sources: [],
        message: "Research was skipped so the patient-facing report would not wait for literature retrieval.",
      });
      const run = agentRunSchema.parse({
        stage: "shodh",
        provider: "none",
        model: "not-run",
        status: "skipped",
      });
      return { shodh: output, agentRuns: appendRun(state.agentRuns, run) };
    })
    .addNode("nidan_agent", async (state) => {
      setActiveStage("Nidan");
      logAssessmentOperation("INFO", "Nidan invocation started.", assessmentId);
      const result = await runNidanAgent({
        symptoms: state.symptoms,
        inputLanguage: state.inputLanguage,
        preferredLanguage: state.preferredLanguage,
        bhasha: required(state.bhasha, "Bhasha"),
        lakshan: required(state.lakshan, "Lakshan"),
        shodh: required(state.shodh, "Shodh"),
        suraksha: required(state.suraksha, "Suraksha"),
      });
      logAssessmentOperation("SUCCESS", "Nidan report schema validated.", assessmentId);
      return {
        finalReport: reportSchema.parse(result.output),
        agentRuns: appendRun(state.agentRuns, result.run),
      };
    })
    .addEdge(START, "bhasha_agent")
    .addEdge("bhasha_agent", "lakshan_agent")
    .addEdge("lakshan_agent", "suraksha_agent")
    .addConditionalEdges(
      "suraksha_agent",
      (state) => {
        const urgency = required(state.suraksha, "Suraksha").urgency;
        return urgency === "emergency" || urgency === "urgent"
          ? "skip_research"
          : "research";
      },
      { skip_research: "skip_shodh_agent", research: "shodh_agent" },
    )
    .addEdge("shodh_agent", "nidan_agent")
    .addEdge("skip_shodh_agent", "nidan_agent")
    .addEdge("nidan_agent", END)
    .compile();
}

export interface RunAssessmentGraphInput {
  assessmentId: string;
  symptoms: IAssessment["symptoms"];
  inputLanguage: string;
  preferredLanguage: string;
  medicalContext?: unknown;
}

export interface RunAssessmentGraphResult {
  report: z.infer<typeof reportSchema>;
  agentRuns: AgentRun[];
}

function minimizeMedicalContext(context: unknown): MedicalContext {
  const parsed = medicalContextSchema.safeParse(context ?? {});
  if (parsed.success) return parsed.data;
  if (typeof context !== "object" || context === null) {
    return medicalContextSchema.parse({});
  }
  const record = context as Record<string, unknown>;
  const fields = ["conditions", "medications", "allergies", "surgeries", "familyHistory"] as const;
  return medicalContextSchema.parse(
    Object.fromEntries(
      fields.map((field) => [
        field,
        Array.isArray(record[field])
          ? record[field]
              .filter((value): value is string => typeof value === "string")
              .slice(0, 10)
              .map((value) => value.slice(0, 200))
          : [],
      ]),
    ),
  );
}

function toPlainSymptoms(value: unknown): unknown {
  if (typeof value !== "object" || value === null || !("toObject" in value)) {
    return value;
  }
  const toObject = (value as { toObject?: () => unknown }).toObject;
  return typeof toObject === "function" ? toObject.call(value) : value;
}

/** Runs the typed five-stage patient assessment graph. */
export async function runAssessmentGraph(
  input: RunAssessmentGraphInput,
): Promise<RunAssessmentGraphResult> {
  logAssessmentOperation("INFO", "Assessment graph initialization started.", input.assessmentId);
  logAssessmentOperation("INFO", "Assessment graph input validation started.", input.assessmentId);
  const graphInputSchema = z
    .object({
      assessmentId: z.string().min(1).max(100),
      symptoms: symptomPayloadSchema,
      inputLanguage: assessmentLanguageSchema,
      preferredLanguage: assessmentLanguageSchema,
    })
    .strict();
  const checkedResult = graphInputSchema.safeParse({
    assessmentId: input.assessmentId,
    symptoms: toPlainSymptoms(input.symptoms),
    inputLanguage: input.inputLanguage,
    preferredLanguage: input.preferredLanguage,
  });
  if (!checkedResult.success) {
    logZodDiagnostics(
      checkedResult.error,
      "assessment input",
      "AssessmentGraphInput",
      input.assessmentId,
      {
        assessmentId: input.assessmentId,
        symptoms: toPlainSymptoms(input.symptoms),
        inputLanguage: input.inputLanguage,
        preferredLanguage: input.preferredLanguage,
      },
    );
    throw checkedResult.error;
  }
  const checked = checkedResult.data;
  logAssessmentOperation("SUCCESS", "Assessment graph input validation successful.", input.assessmentId);
  let activeStage = "LangGraph initial state";
  logAssessmentOperation("INFO", "LangGraph graph compilation started.", input.assessmentId);
  const graph = createAssessmentGraph((stage) => {
    activeStage = stage;
  }, input.assessmentId);
  logAssessmentOperation("SUCCESS", "LangGraph graph compiled.", input.assessmentId);
  logAssessmentOperation("INFO", "LangGraph initial state validation started.", input.assessmentId);
  let result;
  try {
    result = await graph.invoke({
      ...checked,
      medicalContext: minimizeMedicalContext(input.medicalContext),
      agentRuns: [],
    });
  } catch (error) {
    if (isZodError(error)) {
      const schemaName =
        activeStage === "LangGraph initial state"
          ? "AssessmentGraphState"
          : `${activeStage} stage schema`;
      logZodDiagnostics(error, activeStage, schemaName, input.assessmentId);
    }
    throw error;
  }
  const report = reportSchema.parse(result.finalReport);
  const agentRuns = z.array(agentRunSchema).length(5).parse(result.agentRuns);
  return { report, agentRuns };
}
