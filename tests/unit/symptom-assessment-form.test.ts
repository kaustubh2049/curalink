import { describe, expect, it } from "vitest";
import {
  buildAssessmentSubmission,
  validateAssessmentValues,
  type FormValues,
} from "@/components/assessments/symptom-assessment-form";

const validValues: FormValues = {
  primary: "  Headache  ",
  additional: "Nausea\n  Light sensitivity  \n",
  duration: "  2 days  ",
  severity: "6",
  onset: "gradual",
  bodyLocation: "  Forehead  ",
  notes: "  Worse in bright light  ",
  inputLanguage: "Hindi",
  preferredLanguage: "English",
};

describe("Stitch symptom assessment form contract", () => {
  it("keeps the existing required fields and severity bounds", () => {
    const errors = validateAssessmentValues({
      ...validValues,
      primary: " ",
      duration: "",
      severity: "11",
      onset: "",
    });
    expect(errors.primary).toBeDefined();
    expect(errors.duration).toBeDefined();
    expect(errors.severity).toBeDefined();
    expect(errors.onset).toBeDefined();
  });

  it("accepts valid existing fields without requiring optional details", () => {
    expect(validateAssessmentValues({
      ...validValues,
      additional: "",
      bodyLocation: "",
      notes: "",
    })).toEqual({});
  });

  it("builds the unchanged assessment API payload, normalizing text and symptom lines", () => {
    expect(buildAssessmentSubmission(validValues)).toEqual({
      symptoms: {
        primary: "Headache",
        additional: ["Nausea", "Light sensitivity"],
        duration: "2 days",
        severity: 6,
        onset: "gradual",
        bodyLocation: "Forehead",
        notes: "Worse in bright light",
      },
      inputLanguage: "Hindi",
      preferredLanguage: "English",
    });
  });

  it("omits blank optional fields and rejects an invalid onset", () => {
    const submission = buildAssessmentSubmission({ ...validValues, bodyLocation: " ", notes: " " });
    expect(submission.symptoms).not.toHaveProperty("bodyLocation");
    expect(submission.symptoms).not.toHaveProperty("notes");
    expect(() => buildAssessmentSubmission({ ...validValues, onset: "other" })).toThrow("A valid symptom onset is required.");
  });
});
