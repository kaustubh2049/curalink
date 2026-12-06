import { beforeEach, describe, expect, it, vi } from "vitest";

const mocks = vi.hoisted(() => ({
  responses: [] as unknown[],
  prompts: [] as string[],
  retrievePubMedArticles: vi.fn(),
}));

vi.mock("@/server/assessments/llm/structured-output", () => ({
  createGeminiGenerationSchema: (schema: unknown) => schema,
  invokeStructuredWithFallback: async (
    prompt: string,
    schema: { parse: (value: unknown) => unknown },
  ) => {
    mocks.prompts.push(prompt);
    const response = mocks.responses.shift();
    return {
      output: schema.parse(response),
      provider: "groq",
      model: "test-groq-model",
    };
  },
}));

vi.mock("@/server/assessments/research/pubmed", () => ({
  retrievePubMedArticles: mocks.retrievePubMedArticles,
}));

import { runBhashaAgent } from "@/server/assessments/agents/bhasha";
import { runLakshanAgent } from "@/server/assessments/agents/lakshan";
import { runNidanAgent } from "@/server/assessments/agents/nidan";
import { runShodhAgent } from "@/server/assessments/agents/shodh";
import { runSurakshaAgent } from "@/server/assessments/agents/suraksha";
import type { BhashaOutput, LakshanOutput, ShodhOutput, SurakshaOutput } from "@/server/assessments/agents/contracts";
import { languageSymptomExamples } from "../fixtures/assessment-languages";

const symptoms = {
  primary: "Headache",
  additional: [],
  duration: "2 days",
  severity: 4,
  onset: "gradual" as const,
};
const medicalContext = {
  conditions: ["Asthma"],
  medications: ["Inhaler"],
  allergies: ["Pollen"],
  surgeries: [],
  familyHistory: [],
};

function bhashaOutput(inputLanguage = "English", text = JSON.stringify(symptoms)): BhashaOutput {
  return {
    originalSymptomText: text,
    declaredLanguage: inputLanguage as BhashaOutput["declaredLanguage"],
    detectedLanguage: inputLanguage,
    normalizedSymptomDescription: "Headache",
    interpretations: [{ originalPhrase: "Headache", normalizedMeaning: "Headache", certainty: "clear" }],
    translationUncertainty: "none",
    ambiguousExpressions: [],
    clarificationRequired: false,
    clarificationQuestions: [],
  };
}

function lakshanOutput(): LakshanOutput {
  return {
    structuredSymptoms: [{ symptom: "Headache", bodyLocation: null, associatedSymptoms: [], negativeSymptoms: [], evidence: "Headache" }],
    reportedDuration: symptoms.duration,
    reportedSeverity: symptoms.severity,
    onset: symptoms.onset,
    relevantMedicalHistory: ["Asthma"],
    relevantMedications: ["Inhaler"],
    relevantAllergies: ["Pollen"],
    missingInformation: ["Associated symptoms"],
    reportedVersusInferred: [{ detail: "Headache", status: "reported" }],
  };
}

function surakshaOutput(urgency: SurakshaOutput["urgency"] = "consultation"): SurakshaOutput {
  return {
    urgency,
    urgencyRationale: "Mock risk rationale",
    warningSigns: urgency === "emergency" ? ["A possible emergency warning sign."] : [],
    recommendedNextSteps: ["Discuss persistent symptoms with a clinician."],
    relevantRiskFactors: [],
    uncertaintyAndLimitations: "Not clinically validated.",
  };
}

function shodhOutput(status: ShodhOutput["status"] = "empty"): ShodhOutput {
  return { status, query: "", evidenceSummary: "No relevant articles.", sources: [], message: "No sources." };
}

function reportOutput() {
  return {
    summary: "Informational report.",
    possibleExplanations: [{ name: "Headache", reason: "This is a symptom description, not a diagnosis." }],
    urgency: "routine",
    urgencyReason: "Routine",
    warningSigns: [],
    recommendations: [],
    disclaimer: "This is not a diagnosis.",
  };
}

beforeEach(() => {
  mocks.responses = [];
  mocks.prompts = [];
  mocks.retrievePubMedArticles.mockReset();
});

describe("five assessment agents", () => {
  it.each(languageSymptomExamples)("Bhasha preserves original $language input", async ({ language, symptom }) => {
    const inputSymptoms = { ...symptoms, primary: symptom };
    const original = JSON.stringify(inputSymptoms);
    mocks.responses.push(bhashaOutput(language, original));

    const result = await runBhashaAgent({ symptoms: inputSymptoms, inputLanguage: language });

    expect(result.output.originalSymptomText).toBe(original);
    expect(result.output.declaredLanguage).toBe(language);
    expect(result.run.provider).toBe("groq");
  });

  it("uses the validated patient payload as the authoritative original text and language", async () => {
    mocks.responses.push(bhashaOutput("Hindi", "model changed the original payload"));

    const result = await runBhashaAgent({ symptoms, inputLanguage: "English" });

    expect(result.output.originalSymptomText).toBe(JSON.stringify(symptoms));
    expect(result.output.declaredLanguage).toBe("English");
  });

  it("Bhasha keeps unclear expressions marked as uncertain", async () => {
    mocks.responses.push({
      ...bhashaOutput(),
      interpretations: [{ originalPhrase: "head feels strange", normalizedMeaning: "Unclear sensation", certainty: "ambiguous" }],
      translationUncertainty: "some",
      ambiguousExpressions: ["head feels strange"],
      clarificationRequired: true,
      clarificationQuestions: ["Can you describe the sensation?"] ,
    });
    const result = await runBhashaAgent({ symptoms, inputLanguage: "English" });
    expect(result.output.clarificationRequired).toBe(true);
    expect(result.output.translationUncertainty).toBe("some");
  });

  it("Lakshan returns validated extracted symptom and context fields", async () => {
    mocks.responses.push({
      ...lakshanOutput(),
      structuredSymptoms: [
        ...lakshanOutput().structuredSymptoms,
        { symptom: "Dizziness", bodyLocation: null, associatedSymptoms: [], negativeSymptoms: [], evidence: "Not in patient input" },
      ],
      relevantMedicalHistory: ["Asthma", "Diabetes"],
    });
    const result = await runLakshanAgent({
      symptoms,
      bhasha: bhashaOutput(),
      medicalContext,
    });
    expect(result.output.reportedDuration).toBe("2 days");
    expect(result.output.reportedSeverity).toBe(4);
    expect(result.output.structuredSymptoms).toHaveLength(1);
    expect(result.output.relevantMedicalHistory).toEqual(["Asthma"]);
    expect(result.run.stage).toBe("lakshan");
  });

  it("Suraksha retains urgency and patient-facing next steps", async () => {
    mocks.responses.push({
      ...surakshaOutput("emergency"),
      relevantRiskFactors: ["Asthma", "Pregnancy"],
    });
    const result = await runSurakshaAgent({
      symptoms,
      bhasha: bhashaOutput(),
      lakshan: lakshanOutput(),
      medicalContext,
      preferredLanguage: "English",
    });
    expect(result.output.urgency).toBe("emergency");
    expect(result.output.warningSigns).toContain("A possible emergency warning sign.");
    expect(result.output.recommendedNextSteps).toHaveLength(1);
    expect(result.output.relevantRiskFactors).toEqual(["Asthma"]);
  });

  it("Shodh returns an explicit unavailable result when PubMed retrieval fails", async () => {
    mocks.retrievePubMedArticles.mockRejectedValue(new Error("network failure"));
    const result = await runShodhAgent(lakshanOutput());
    expect(result.output.status).toBe("unavailable");
    expect(result.output.sources).toEqual([]);
  });

  it("Shodh filters model PMIDs against records fetched by the backend", async () => {
    mocks.retrievePubMedArticles.mockResolvedValue({
      query: "headache[Title/Abstract]",
      articles: [{
        title: "Retrieved record",
        authors: ["Author"],
        journal: "Journal",
        publicationDate: "2024",
        pmid: "123456",
        doi: null,
        url: "https://pubmed.ncbi.nlm.nih.gov/123456/",
        abstract: "Retrieved abstract text.",
      }],
    });
    mocks.responses.push({
      evidenceSummary: "The record discusses symptoms generally.",
      relevantStudies: [
        { pmid: "123456", relevanceSummary: "General context." },
        { pmid: "999999", relevanceSummary: "Invented citation must be removed." },
      ],
    });
    const result = await runShodhAgent(lakshanOutput());
    expect(result.output.sources.map((source) => source.pmid)).toEqual(["123456"]);
    expect(result.output.status).toBe("available");
  });

  it("Nidan preserves Suraksha emergency urgency and attaches only verified citations", async () => {
    mocks.responses.push(reportOutput());
    const result = await runNidanAgent({
      symptoms,
      inputLanguage: "English",
      preferredLanguage: "English",
      bhasha: bhashaOutput(),
      lakshan: lakshanOutput(),
      shodh: shodhOutput("skipped"),
      suraksha: surakshaOutput("emergency"),
    });
    expect(result.output.urgency).toBe("emergency");
    expect(result.output.recommendations).toContain("Discuss persistent symptoms with a clinician.");
    expect(result.output.researchSources).toBeUndefined();
  });
});
