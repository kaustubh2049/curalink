import { afterEach, describe, expect, it, vi } from "vitest";

import { getAssessment, getAssessmentHistory } from "@/lib/api";

afterEach(() => {
  vi.unstubAllGlobals();
});

describe("getAssessment", () => {
  it("accepts a completed response containing the report", async () => {
    const assessmentId = "65a000000000000000000001";
    const result = {
      summary: "Completed report",
      possibleExplanations: [
        { name: "Example", reason: "Example supporting reason." },
      ],
      urgency: "routine",
      urgencyReason: "No urgent signs reported.",
      warningSigns: [],
      recommendations: ["Follow up with a clinician if symptoms persist."],
      disclaimer: "For information only.",
      researchStatus: "available",
      researchSources: [{
        title: "A relevant article",
        authors: ["A. Author"],
        journal: "Example Journal",
        publicationDate: "2024",
        pmid: "123456",
        doi: null,
        url: "https://pubmed.ncbi.nlm.nih.gov/123456/",
        abstract: "Short excerpt.",
        relevanceSummary: "General context only.",
      }],
    };
    vi.stubGlobal(
      "fetch",
      vi.fn().mockResolvedValue(
        new Response(
          JSON.stringify({
            success: true,
            data: {
              _id: assessmentId,
              symptoms: {
                primary: "Test symptom",
                additional: [],
                duration: "1 day",
                severity: 4,
                onset: "gradual",
              },
              inputLanguage: "English",
              preferredLanguage: "English",
              status: "completed",
              agentRuns: [
                { stage: "bhasha", provider: "groq", model: "legacy-model", status: "completed" },
                { stage: "lakshan", provider: "groq", model: "current-model", status: "completed" },
              ],
              result,
              clinicianReviews: [{
                clinicianName: "Dr. Example",
                notes: "Please arrange a follow-up visit.",
                status: "completed",
                updatedAt: "2026-03-02T12:00:00.000Z",
              }],
              createdAt: "2026-03-01T12:00:00.000Z",
              completedAt: "2026-03-01T12:00:02.000Z",
            },
          }),
          { status: 200, headers: { "Content-Type": "application/json" } },
        ),
      ),
    );

    await expect(getAssessment(assessmentId)).resolves.toMatchObject({
      _id: assessmentId,
      status: "completed",
      agentRuns: [
        { stage: "bhasha", provider: "groq", model: "legacy-model", status: "completed" },
        { stage: "lakshan", provider: "groq", model: "current-model", status: "completed" },
      ],
      result,
      clinicianReviews: [{
        clinicianName: "Dr. Example",
        notes: "Please arrange a follow-up visit.",
        status: "completed",
        updatedAt: "2026-03-02T12:00:00.000Z",
      }],
    });
    expect(fetch).toHaveBeenCalledWith(
      `/api/v1/assessments/${assessmentId}`,
      expect.objectContaining({ cache: "no-store" }),
    );
  });
});

describe("getAssessmentHistory clinician review indicator", () => {
  it("accepts and returns the per-assessment review availability flag", async () => {
    vi.stubGlobal("fetch", vi.fn().mockResolvedValue(new Response(JSON.stringify({
      success: true,
      data: [{
        assessmentId: "65a000000000000000000002",
        primarySymptom: "Headache",
        severity: 4,
        status: "completed",
        urgency: "routine",
        createdAt: "2026-03-01T12:00:00.000Z",
        completedAt: "2026-03-01T12:05:00.000Z",
        hasClinicianReview: true,
      }],
    }), { status: 200, headers: { "Content-Type": "application/json" } })));

    await expect(getAssessmentHistory()).resolves.toMatchObject([
      { assessmentId: "65a000000000000000000002", hasClinicianReview: true },
    ]);
  });
});
