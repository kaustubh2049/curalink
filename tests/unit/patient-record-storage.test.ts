import { describe, expect, it } from "vitest";
import { normalizePatientFileName, validatePatientFile } from "@/server/portal/patient-records";

describe("local patient document validation", () => {
  it("accepts only supported files whose signatures match their declared type", () => {
    expect(validatePatientFile("application/pdf", new TextEncoder().encode("%PDF-1.7 synthetic"))).toBe(true);
    expect(validatePatientFile("image/png", new Uint8Array([137, 80, 78, 71, 13, 10, 26, 10, 0]))).toBe(true);
    expect(validatePatientFile("image/jpeg", new Uint8Array([255, 216, 255, 0]))).toBe(true);
    expect(validatePatientFile("application/pdf", new TextEncoder().encode("not a pdf"))).toBe(false);
    expect(validatePatientFile("text/html", new TextEncoder().encode("<script>"))).toBe(false);
    expect(validatePatientFile("application/pdf", new Uint8Array(15 * 1024 * 1024 + 1))).toBe(false);
  });

  it("stores a clean filename label without path components or control characters", () => {
    expect(normalizePatientFileName("../blood-test.pdf")).toBe("blood-test.pdf");
    expect(normalizePatientFileName("bad\nname.png")).toBe("badname.png");
  });
});
