import { beforeEach, describe, expect, it, vi } from "vitest";

const mocks = vi.hoisted(() => ({
  order: [] as string[],
  risk: "consultation" as "emergency" | "urgent" | "consultation" | "general",
  invalidLakshan: false,
  nidanInput: undefined as unknown,
  bhasha: vi.fn(),
  lakshan: vi.fn(),
  suraksha: vi.fn(),
  shodh: vi.fn(),
  nidan: vi.fn(),
}));

vi.mock("@/server/assessments/agents/bhasha", () => ({ runBhashaAgent: mocks.bhasha }));
vi.mock("@/server/assessments/agents/lakshan", () => ({ runLakshanAgent: mocks.lakshan }));
vi.mock("@/server/assessments/agents/suraksha", () => ({ runSurakshaAgent: mocks.suraksha }));
vi.mock("@/server/assessments/agents/shodh", () => ({ runShodhAgent: mocks.shodh }));
vi.mock("@/server/assessments/agents/nidan", () => ({ runNidanAgent: mocks.nidan }));

import { runAssessmentGraph } from "@/server/assessments/graph/assessment";
import Assessment from "@/server/models/Assessment";
import { symptomPayloadSchema } from "@/server/assessments/agents/contracts";

const symptoms = {
  primary: "Headache",
  additional: [],
  duration: "2 days",
  severity: 4,
  onset: "gradual" as const,
};
const lakshanOutput = {
  researchSearchTerms: ["headache"],
  structuredSymptoms: [{ symptom: "Headache", bodyLocation: null, associatedSymptoms: [], negativeSymptoms: [], evidence: "Headache" }],
  reportedDuration: "2 days",
  reportedSeverity: 4,
  onset: "gradual",
  relevantMedicalHistory: [],
  relevantMedications: [],
  relevantAllergies: [],
  missingInformation: [],
  reportedVersusInferred: [{ detail: "Headache", status: "reported" }],
};
const surakshaOutput = {
  urgency: "consultation",
  urgencyRationale: "Mock risk rationale",
  warningSigns: [],
  recommendedNextSteps: ["Contact a clinician if symptoms persist."],
  relevantRiskFactors: [],
  uncertaintyAndLimitations: "Not clinically validated.",
};
const shodhOutput = {
  status: "empty",
  query: "",
  evidenceSummary: "No articles.",
  sources: [],
  message: "No useful records were found.",
};
const report = {
  summary: "Informational report.",
  possibleExplanations: [],
  urgency: "routine",
  urgencyReason: "Routine",
  warningSigns: [],
  recommendations: [],
  disclaimer: "Not a diagnosis.",
};

function run(stage: "lakshan" | "suraksha" | "shodh" | "nidan") {
  return { stage, provider: "groq" as const, model: "mock-model", status: "completed" as const };
}

beforeEach(() => {
  mocks.order = [];
  mocks.risk = "consultation";
  mocks.invalidLakshan = false;
  mocks.nidanInput = undefined;
  mocks.bhasha.mockReset();
  mocks.lakshan.mockReset().mockImplementation(async () => {
    mocks.order.push("lakshan");
    return {
      output: mocks.invalidLakshan ? { ...lakshanOutput, reportedSeverity: "invalid" } : lakshanOutput,
      run: run("lakshan"),
    };
  });
  mocks.suraksha.mockReset().mockImplementation(async () => {
    mocks.order.push("suraksha");
    return { output: { ...surakshaOutput, urgency: mocks.risk }, run: run("suraksha") };
  });
  mocks.shodh.mockReset().mockImplementation(async () => {
    mocks.order.push("shodh");
    return { output: shodhOutput, run: run("shodh") };
  });
  mocks.nidan.mockReset().mockImplementation(async (input: unknown) => {
    mocks.order.push("nidan");
    mocks.nidanInput = input;
    return { output: report, run: run("nidan") };
  });
});

const input = {
  assessmentId: "test-assessment-id",
  symptoms,
  inputLanguage: "English",
  preferredLanguage: "English",
  medicalContext: { conditions: ["Asthma"], medications: [], allergies: [], surgeries: [], familyHistory: [] },
};

describe("LangGraph assessment workflow", () => {
  it("runs Lakshan → Suraksha → conditional Shodh → Nidan with direct patient input", async () => {
    const result = await runAssessmentGraph(input);
    expect(mocks.order).toEqual(["lakshan", "suraksha", "shodh", "nidan"]);
    expect(mocks.bhasha).not.toHaveBeenCalled();
    expect(result.agentRuns.map((item) => item.stage)).toEqual([
      "lakshan", "suraksha", "shodh", "nidan",
    ]);
    expect(mocks.lakshan).toHaveBeenCalledWith({
      symptoms,
      inputLanguage: "English",
      preferredLanguage: "English",
      medicalContext: input.medicalContext,
    });
    expect(mocks.nidanInput).toMatchObject({
      lakshan: lakshanOutput,
      shodh: shodhOutput,
      suraksha: surakshaOutput,
    });
  });

  it("normalizes a persisted Mongoose symptom subdocument before graph validation", async () => {
    const assessment = new Assessment({
      patientId: "507f1f77bcf86cd799439011",
      symptoms,
      inputLanguage: "English",
      preferredLanguage: "English",
      status: "pending",
    });
    expect(symptomPayloadSchema.safeParse(assessment.symptoms).success).toBe(false);

    const result = await runAssessmentGraph({
      ...input,
      symptoms: assessment.symptoms,
    });

    expect(result.report).toEqual(report);
    expect(mocks.bhasha).not.toHaveBeenCalled();
    expect(mocks.lakshan).toHaveBeenCalledWith({
      symptoms,
      inputLanguage: "English",
      preferredLanguage: "English",
      medicalContext: input.medicalContext,
    });
  });

  it.each(["urgent", "emergency"] as const)("skips Shodh for %s risk and records the skip", async (risk) => {
    mocks.risk = risk;
    const result = await runAssessmentGraph(input);
    expect(mocks.order).toEqual(["lakshan", "suraksha", "nidan"]);
    expect(result.agentRuns[2]).toEqual({
      stage: "shodh",
      provider: "none",
      model: "not-run",
      status: "skipped",
      latencyMs: 0,
      retryCount: 0,
    });
    expect(mocks.nidanInput).toMatchObject({ shodh: { status: "skipped" } });
    if (risk === "emergency") {
      expect(mocks.nidanInput).toMatchObject({ suraksha: { urgency: "emergency" } });
    }
  });

  it("does not continue when a stage returns an invalid structured result", async () => {
    mocks.invalidLakshan = true;
    await expect(runAssessmentGraph(input)).rejects.toThrow();
    expect(mocks.lakshan).toHaveBeenCalledTimes(1);
    expect(mocks.suraksha).not.toHaveBeenCalled();
    expect(mocks.nidan).not.toHaveBeenCalled();
  });
});
