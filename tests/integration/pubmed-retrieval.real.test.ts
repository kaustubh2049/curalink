import { beforeAll, describe, expect, it } from "vitest";

import { retrievePubMedArticles } from "@/server/assessments/research/pubmed";
import type { LakshanOutput } from "@/server/assessments/agents/contracts";
import { loadLocalIntegrationEnv } from "./load-local-integration-env";

const enabled = process.env.RUN_PUBMED_INTEGRATION === "true";
if (enabled) loadLocalIntegrationEnv();

const syntheticLakshan: LakshanOutput = {
  researchSearchTerms: ["headache"],
  structuredSymptoms: [{
    symptom: "headache",
    bodyLocation: null,
    associatedSymptoms: [],
    negativeSymptoms: [],
    evidence: "synthetic test symptom",
  }],
  reportedDuration: "1 day",
  reportedSeverity: 2,
  onset: "gradual",
  relevantMedicalHistory: [],
  relevantMedications: [],
  relevantAllergies: [],
  missingInformation: [],
  reportedVersusInferred: [],
};

describe.skipIf(!enabled)("real PubMed retrieval integration (synthetic query only)", () => {
  beforeAll(() => {
    if (!enabled) return;
    expect(
      process.env.NCBI_EMAIL,
      "Set NCBI_EMAIL before enabling live PubMed tests",
    ).toBeTruthy();
  });

  it("retrieves no more than five real records from NCBI", async () => {
    const result = await retrievePubMedArticles(syntheticLakshan);
    expect(result.articles.length).toBeLessThanOrEqual(5);
    for (const article of result.articles) {
      expect(article.pmid).toMatch(/^\d+$/);
      expect(article.url).toBe(`https://pubmed.ncbi.nlm.nih.gov/${article.pmid}/`);
    }
  }, 20_000);
});
