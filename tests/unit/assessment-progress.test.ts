import { describe, expect, it } from "vitest";

import {
  ASSESSMENT_PROGRESS_STAGES,
  getAssessmentProgress,
} from "@/components/assessments/assessment-progress";

describe("patient assessment progress timeline", () => {
  const createdAt = "2026-12-08T00:00:00.000Z";
  const baseTime = Date.parse(createdAt);

  it("always displays the five patient-facing stages in order", () => {
    expect(ASSESSMENT_PROGRESS_STAGES.map((stage) => stage.name)).toEqual([
      "Bhasha",
      "Lakshan",
      "Suraksha",
      "Shodh",
      "Nidan",
    ]);
  });

  it("keeps the initial language preparation active while pending", () => {
    const progress = getAssessmentProgress("pending", createdAt, [], undefined, undefined, baseTime + 60_000);
    expect(progress.map((stage) => stage.state)).toEqual([
      "active", "pending", "pending", "pending", "pending",
    ]);
  });

  it("illustrates advancing stages during processing without completing the assessment", () => {
    const progress = getAssessmentProgress("processing", createdAt, [], undefined, createdAt, baseTime + 19_000);
    expect(progress.map((stage) => stage.state)).toEqual([
      "completed", "completed", "active", "pending", "pending",
    ]);
  });

  it("marks Shodh as not required only when execution metadata says it was skipped", () => {
    const progress = getAssessmentProgress(
      "completed",
      createdAt,
      [{ stage: "shodh", provider: "none", model: "not-run", status: "skipped" }],
      "skipped",
      undefined,
      baseTime,
    );
    expect(progress[3]).toMatchObject({ state: "skipped", detail: "Not required" });
    expect(progress.filter((stage) => stage.state === "completed")).toHaveLength(4);
  });

  it("distinguishes unavailable research from skipped research", () => {
    const progress = getAssessmentProgress(
      "completed",
      createdAt,
      [{ stage: "shodh", provider: "pubmed", model: "NCBI E-utilities", status: "unavailable" }],
      "unavailable",
      undefined,
      baseTime,
    );
    expect(progress[3]).toMatchObject({ state: "completed", detail: "Sources unavailable" });
  });

  it("finishes every step on saved completion and stops the timeline on failure", () => {
    expect(getAssessmentProgress("completed", createdAt, [], "available", undefined, baseTime)
      .every((stage) => stage.state === "completed")).toBe(true);
    expect(getAssessmentProgress("failed", createdAt, [], undefined, undefined, baseTime)).toEqual([]);
  });
});
