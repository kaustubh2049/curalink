import { describe, expect, it, vi } from "vitest";
import { z } from "zod";

import { logProviderError, logZodDiagnostics } from "@/server/assessments/diagnostics";

describe("assessment validation diagnostics", () => {
  it("records safe paths and types without logging rejected patient values", () => {
    const log = vi.spyOn(console, "log").mockImplementation(() => undefined);
    const schema = z.object({ symptoms: z.string() }).strict();
    const parsed = schema.safeParse({ symptoms: 42, privateNotes: "synthetic private symptom" });
    if (parsed.success) throw new Error("Expected validation to fail.");

    logZodDiagnostics(parsed.error, "assessment input", "AssessmentInput", "synthetic-id", {
      symptoms: 42,
      privateNotes: "synthetic private symptom",
    });

    const output = log.mock.calls.flat().join(" ");
    expect(output).toContain("assessment input");
    expect(output).toContain("AssessmentInput");
    expect(output).toContain("symptoms: invalid_type; expected=string; received=number");
    expect(output).not.toContain("synthetic private symptom");
  });

  it("logs provider statuses, codes, nested errors, and messages with prompt data redacted", () => {
    const log = vi.spyOn(console, "log").mockImplementation(() => undefined);
    const prompt = '{"symptoms":"synthetic headache", "severity":2, "condition":"synthetic asthma"}';
    const groqError = Object.assign(
      new Error("400 invalid schema near synthetic headache, severity 2"),
      { statusCode: 400, code: "BAD_RESPONSE_SCHEMA" },
    );
    const geminiError = Object.assign(new Error("deadline exceeded"), {
      status: 504,
      code: "DEADLINE_EXCEEDED",
    });

    logProviderError(
      new AggregateError([groqError, new AggregateError([geminiError])]),
      "groq/gemini",
      "Lakshan invocation/validation",
      "LakshanOutput",
      prompt,
    );

    const output = log.mock.calls.flat().join(" ");
    expect(output).toContain("root.errors[0]");
    expect(output).toContain("status=400");
    expect(output).toContain("code=BAD_RESPONSE_SCHEMA");
    expect(output).toContain("message=400 invalid schema near [redacted]");
    expect(output).toContain("root.errors[1].errors[0]");
    expect(output).toContain("status=504");
    expect(output).toContain("code=DEADLINE_EXCEEDED");
    expect(output).not.toContain("synthetic headache");
    expect(output).not.toContain("synthetic asthma");
    expect(output).not.toContain("severity 2");
  });
});
