import { afterEach, beforeAll, describe, expect, it, vi } from "vitest";

import {
  acquireMedicineAnalysisSubmission,
  medicineAnalysisSchema,
  type MedicineAnalysis,
} from "@/lib/medicine-analysis";
import {
  analyzeMedicineImage,
  validateMedicineImage,
} from "@/server/ai/medicine-analyzer";

const report: MedicineAnalysis = {
  identification: {
    medicineName: "Example tablet",
    brandName: null,
    genericName: "Example ingredient",
    activeIngredients: ["Example ingredient"],
    strength: "10 mg",
    formulation: "Tablet",
    confidence: "high",
    identifiedInformation: ["The printed name is legible."],
    uncertainInformation: [],
    uncertainties: [],
  },
  uses: ["General educational use."],
  dosageInformation: {
    labelInstructions: null,
    generalReference: null,
    foodTiming: null,
    timingAndFrequency: null,
    notes: ["Ask a pharmacist about instructions."],
  },
  sideEffects: { common: [], serious: [] },
  precautions: [],
  interactions: [],
  storageInstructions: [],
  medicalWarnings: [],
  identificationSuccessful: true,
  disclaimer: "Model-supplied disclaimer.",
};

beforeAll(() => {
  process.env.GEMINI_API_KEY ??= "unit-test-key";
});

afterEach(() => {
  vi.unstubAllGlobals();
});

function jsonResponse(text: string, status = 200) {
  return new Response(
    JSON.stringify({
      candidates: [{ content: { parts: [{ text }] } }],
    }),
    { status, headers: { "Content-Type": "application/json" } },
  );
}

function validatedImage() {
  return {
    bytes: Buffer.from([137, 80, 78, 71, 13, 10, 26, 10]),
    mimeType: "image/png" as const,
  };
}

describe("medicine image validation", () => {
  it.each([
    ["image/jpeg", "label.jpeg", [0xff, 0xd8, 0xff]],
    ["image/png", "label.png", [137, 80, 78, 71, 13, 10, 26, 10]],
    ["image/webp", "label.webp", [...Buffer.from("RIFF1234WEBP", "ascii")]],
  ])("accepts a valid %s image", async (mimeType, name, bytes) => {
    const file = new File([new Uint8Array(bytes)], name, { type: mimeType });
    const image = await validateMedicineImage(file);
    expect(image.mimeType).toBe(mimeType);
    expect(image.bytes).toEqual(Buffer.from(bytes));
  });

  it("rejects an empty image", async () => {
    const file = new File([], "empty.png", { type: "image/png" });
    await expect(validateMedicineImage(file)).rejects.toMatchObject({
      status: 422,
    });
  });
});

describe("Gemini medicine analysis", () => {
  it("sends image bytes to Gemini and validates a structured response", async () => {
    const fetchMock = vi.fn().mockResolvedValue(jsonResponse(JSON.stringify(report)));
    vi.stubGlobal("fetch", fetchMock);

    const result = await analyzeMedicineImage(validatedImage());
    const [url, init] = fetchMock.mock.calls[0] as [string, RequestInit];
    const payload = JSON.parse(String(init.body));

    expect(url).toContain("generativelanguage.googleapis.com");
    expect(url).not.toContain("unit-test-key");
    expect(new Headers(init.headers).get("x-goog-api-key")).toBe("unit-test-key");
    expect(payload.contents[0].parts[1].inlineData.mimeType).toBe("image/png");
    expect(payload.contents[0].parts[1].inlineData.data).toBe(
      validatedImage().bytes.toString("base64"),
    );
    expect(result.dosageInformation.generalReference).toBeNull();
    expect(result.disclaimer).toContain("AI-generated general information");
  });

  it("keeps unrecognized and low-confidence results explicit", async () => {
    const unrecognized: MedicineAnalysis = {
      ...report,
      identification: {
        ...report.identification,
        medicineName: null,
        confidence: "low",
      },
      identificationSuccessful: false,
      uses: [],
    };
    vi.stubGlobal(
      "fetch",
      vi.fn().mockResolvedValue(jsonResponse(JSON.stringify(unrecognized))),
    );

    const result = await analyzeMedicineImage(validatedImage());
    expect(result.identificationSuccessful).toBe(false);
    expect(result.identification.medicineName).toBeNull();
    expect(result.identification.confidence).toBe("low");
    expect(result.uses).toEqual([]);
  });

  it.each(["not json", JSON.stringify({ identification: { confidence: "high" } })])(
    "rejects invalid Gemini response data",
    async (modelText) => {
      vi.stubGlobal(
        "fetch",
        vi.fn().mockResolvedValue(jsonResponse(modelText)),
      );
      await expect(analyzeMedicineImage(validatedImage())).rejects.toMatchObject({
        status: 503,
      });
    },
  );

  it("converts Gemini HTTP failures to a safe application error", async () => {
    vi.stubGlobal(
      "fetch",
      vi.fn().mockResolvedValue(jsonResponse("private provider detail", 500)),
    );
    await expect(analyzeMedicineImage(validatedImage())).rejects.toMatchObject({
      status: 503,
      message: "Medicine analysis is temporarily unavailable. Please try again.",
    });
  });
});

describe("medicine analyzer UI submission lock", () => {
  it("does not acquire a second submission while one is in flight", () => {
    const lock = { current: false };
    expect(acquireMedicineAnalysisSubmission(lock)).toBe(true);
    expect(acquireMedicineAnalysisSubmission(lock)).toBe(false);
    lock.current = false;
    expect(acquireMedicineAnalysisSubmission(lock)).toBe(true);
  });

  it("validates the report shape used by the UI", () => {
    expect(medicineAnalysisSchema.safeParse(report).success).toBe(true);
    expect(
      medicineAnalysisSchema.safeParse({ ...report, unknown: "ignored" }).success,
    ).toBe(false);
  });
});
