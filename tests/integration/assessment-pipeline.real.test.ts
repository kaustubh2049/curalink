import { beforeEach, describe, expect, it, vi } from "vitest";

const mocks = vi.hoisted(() => ({ retrievePubMedArticles: vi.fn() }));

vi.mock("@/server/assessments/research/pubmed", () => ({
  retrievePubMedArticles: mocks.retrievePubMedArticles,
}));

import { reportSchema } from "@/server/ai/assessment-report";
import { runAssessmentGraph } from "@/server/assessments/graph/assessment";
import { loadLocalIntegrationEnv } from "./load-local-integration-env";

const enabled = process.env.RUN_ASSESSMENT_PIPELINE_INTEGRATION === "true";
if (enabled) loadLocalIntegrationEnv();

const hasProviders = Boolean(
  process.env.GROQ_API_KEY?.trim() && process.env.GEMINI_API_KEY?.trim(),
);
const integrationTest = enabled && hasProviders ? it : it.skip;

beforeEach(() => {
  mocks.retrievePubMedArticles.mockReset().mockResolvedValue({
    query: "synthetic test query",
    articles: [],
  });
});

describe("real five-stage assessment pipeline (synthetic data only)", () => {
  integrationTest("runs all graph stages and validates the final report", async () => {
    const result = await runAssessmentGraph({
      assessmentId: "synthetic-pipeline-integration",
      symptoms: {
        primary: "Mild headache",
        additional: [],
        duration: "2 days",
        severity: 2,
        onset: "gradual",
      },
      inputLanguage: "English",
      preferredLanguage: "English",
      medicalContext: {},
    });

    expect(reportSchema.safeParse(result.report).success).toBe(true);
    expect(result.agentRuns.map((run) => run.stage)).toEqual([
      "bhasha",
      "lakshan",
      "suraksha",
      "shodh",
      "nidan",
    ]);
    expect(result.agentRuns.filter((run) => ["bhasha", "lakshan", "suraksha", "nidan"].includes(run.stage)))
      .toEqual(expect.arrayContaining([
        expect.objectContaining({ stage: "bhasha", provider: expect.stringMatching(/^(groq|gemini)$/) }),
        expect.objectContaining({ stage: "lakshan", provider: expect.stringMatching(/^(groq|gemini)$/) }),
        expect.objectContaining({ stage: "suraksha", provider: expect.stringMatching(/^(groq|gemini)$/) }),
        expect.objectContaining({ stage: "nidan", provider: expect.stringMatching(/^(groq|gemini)$/) }),
      ]));
  }, 240_000);
});
