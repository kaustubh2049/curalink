import { afterEach, describe, expect, it, vi } from "vitest";

const mocks = vi.hoisted(() => ({
  requireRole: vi.fn(),
  analyzeMedicineImage: vi.fn(),
}));

vi.mock("@/server/auth/guards", () => ({
  requireRole: mocks.requireRole,
}));

vi.mock("@/server/ai/medicine-analyzer", async (importOriginal) => {
  const actual = await importOriginal<
    typeof import("@/server/ai/medicine-analyzer")
  >();
  return {
    ...actual,
    analyzeMedicineImage: mocks.analyzeMedicineImage,
  };
});

import { POST as analyzeMedicine } from "@/app/api/v1/medicine-analyzer/analyze/route";
import { AppError } from "@/server/errors";
import type { MedicineAnalysis } from "@/lib/medicine-analysis";

const report: MedicineAnalysis = {
  identification: {
    medicineName: "Test medicine",
    brandName: null,
    genericName: "Test ingredient",
    activeIngredients: ["Test ingredient"],
    strength: "Visible test strength",
    formulation: "Tablet",
    confidence: "high",
    identifiedInformation: ["The test label is readable."],
    uncertainInformation: [],
    uncertainties: [],
  },
  uses: ["Test-only general information."],
  dosageInformation: {
    labelInstructions: null,
    generalReference: null,
    foodTiming: null,
    timingAndFrequency: null,
    notes: [],
  },
  sideEffects: { common: [], serious: [] },
  precautions: [],
  interactions: [],
  storageInstructions: [],
  medicalWarnings: [],
  identificationSuccessful: true,
  disclaimer: "Test disclaimer.",
};

function requestWithFile(file?: File) {
  const formData = new FormData();
  if (file) formData.append("image", file);
  return new Request("http://localhost/api/v1/medicine-analyzer/analyze", {
    method: "POST",
    body: formData,
  });
}

function pngFile(bytes = new Uint8Array([137, 80, 78, 71, 13, 10, 26, 10])) {
  return new File([bytes], "medicine.png", { type: "image/png" });
}

afterEach(() => {
  mocks.requireRole.mockReset();
  mocks.analyzeMedicineImage.mockReset();
});

describe("POST /api/v1/medicine-analyzer/analyze", () => {
  it("accepts a valid image and returns the structured analysis", async () => {
    mocks.requireRole.mockResolvedValue({ role: "patient" });
    mocks.analyzeMedicineImage.mockResolvedValue(report);

    const response = await analyzeMedicine(requestWithFile(pngFile()));
    const body = await response.json();

    expect(response.status).toBe(200);
    expect(body.data.identification.medicineName).toBe("Test medicine");
    expect(mocks.analyzeMedicineImage).toHaveBeenCalledWith({
      bytes: Buffer.from([137, 80, 78, 71, 13, 10, 26, 10]),
      mimeType: "image/png",
    });
  });

  it("rejects a missing image", async () => {
    mocks.requireRole.mockResolvedValue({ role: "patient" });

    const response = await analyzeMedicine(requestWithFile());
    expect(response.status).toBe(422);
    expect(mocks.analyzeMedicineImage).not.toHaveBeenCalled();
  });

  it("rejects an unsupported or spoofed image type", async () => {
    mocks.requireRole.mockResolvedValue({ role: "patient" });
    const file = new File(["not an image"], "medicine.png", {
      type: "image/png",
    });

    const response = await analyzeMedicine(requestWithFile(file));
    expect(response.status).toBe(422);
    expect(mocks.analyzeMedicineImage).not.toHaveBeenCalled();
  });

  it("rejects an oversized image", async () => {
    mocks.requireRole.mockResolvedValue({ role: "patient" });
    const bytes = new Uint8Array(8 * 1024 * 1024 + 1);
    const response = await analyzeMedicine(requestWithFile(pngFile(bytes)));

    expect(response.status).toBe(413);
    expect(mocks.analyzeMedicineImage).not.toHaveBeenCalled();
  });

  it("requires an authenticated patient", async () => {
    mocks.requireRole.mockRejectedValue(
      new AppError("UNAUTHENTICATED", "Authentication required.", 401),
    );

    const response = await analyzeMedicine(requestWithFile(pngFile()));
    expect(response.status).toBe(401);
    expect(mocks.analyzeMedicineImage).not.toHaveBeenCalled();
  });

  it("returns a safe dependency error when Gemini fails", async () => {
    mocks.requireRole.mockResolvedValue({ role: "patient" });
    mocks.analyzeMedicineImage.mockRejectedValue(
      new AppError(
        "DEPENDENCY_UNAVAILABLE",
        "Medicine analysis is temporarily unavailable. Please try again.",
        503,
      ),
    );

    const response = await analyzeMedicine(requestWithFile(pngFile()));
    const body = await response.json();
    expect(response.status).toBe(503);
    expect(body.message).toBe(
      "Medicine analysis is temporarily unavailable. Please try again.",
    );
  });
});
