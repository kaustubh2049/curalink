import { describe, expect, it, vi } from "vitest";

import { retrievePubMedArticles } from "@/server/assessments/research/pubmed";
import type { LakshanOutput } from "@/server/assessments/agents/contracts";

const lakshan: LakshanOutput = {
  researchSearchTerms: ["headache"],
  structuredSymptoms: [{
    symptom: "headache",
    bodyLocation: null,
    associatedSymptoms: [],
    negativeSymptoms: [],
    evidence: "headache",
  }],
  reportedDuration: "2 days",
  reportedSeverity: 4,
  onset: "gradual",
  relevantMedicalHistory: [],
  relevantMedications: [],
  relevantAllergies: [],
  missingInformation: [],
  reportedVersusInferred: [],
};

describe("PubMed retrieval", () => {
  it("uses Lakshan's English search metadata for native-language symptoms", async () => {
    const fetcher = vi.fn(async () => new Response(JSON.stringify({ esearchresult: { idlist: [] } })));
    const result = await retrievePubMedArticles({
      ...lakshan,
      researchSearchTerms: ["headache", "nausea"],
      structuredSymptoms: [{
        symptom: "डोकेदुखी",
        bodyLocation: null,
        associatedSymptoms: [],
        negativeSymptoms: [],
        evidence: "dok dukhtay",
      }],
    }, fetcher as typeof fetch);

    expect(result.query).toContain("headache[Title/Abstract]");
    expect(result.query).toContain("nausea[Title/Abstract]");
    expect(result.query).not.toContain("डोकेदुखी");
    expect(fetcher).toHaveBeenCalledTimes(1);
  });

  it("retrieves bounded PubMed XML records and extracts source metadata", async () => {
    const fetcher = vi.fn()
      .mockResolvedValueOnce(new Response(JSON.stringify({ esearchresult: { idlist: ["123456", "987654"] } })))
      .mockResolvedValueOnce(new Response(`<?xml version="1.0"?>
        <PubmedArticleSet>
          <PubmedArticle>
            <MedlineCitation><PMID>123456</PMID><Article>
              <ArticleTitle>A <i>headache</i> study</ArticleTitle>
              <AuthorList><Author><ForeName>Ada</ForeName><LastName>Example</LastName></Author></AuthorList>
              <Journal><Title>Example Journal</Title><JournalIssue><PubDate><Year>2024</Year></PubDate></JournalIssue></Journal>
              <Abstract><AbstractText Label="BACKGROUND">A bounded abstract.</AbstractText></Abstract>
              <ELocationID EIdType="doi">10.1000/example</ELocationID>
            </Article></MedlineCitation>
            <PubmedData><ArticleIdList><ArticleId IdType="pubmed">123456</ArticleId></ArticleIdList></PubmedData>
          </PubmedArticle>
          <PubmedArticle><MedlineCitation><PMID>111111</PMID></MedlineCitation></PubmedArticle>
        </PubmedArticleSet>`));

    const result = await retrievePubMedArticles(lakshan, fetcher as typeof fetch);

    expect(result.query).toContain("headache[Title/Abstract]");
    expect(result.articles).toHaveLength(1);
    expect(result.articles[0]).toMatchObject({
      title: "A headache study",
      authors: ["Ada Example"],
      journal: "Example Journal",
      publicationDate: "2024",
      pmid: "123456",
      doi: "10.1000/example",
      abstract: "A bounded abstract.",
      url: "https://pubmed.ncbi.nlm.nih.gov/123456/",
    });
    expect(fetcher).toHaveBeenCalledTimes(2);
    expect(String(fetcher.mock.calls[0][0])).toContain("retmax=5");
  });

  it("returns no articles without making the detail request when PubMed has no hits", async () => {
    const fetcher = vi.fn().mockResolvedValue(
      new Response(JSON.stringify({ esearchresult: { idlist: [] } })),
    );
    const result = await retrievePubMedArticles(lakshan, fetcher as typeof fetch);
    expect(result.articles).toEqual([]);
    expect(fetcher).toHaveBeenCalledTimes(1);
  });
});
