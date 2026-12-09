import { afterEach, beforeAll, describe, expect, it, vi } from "vitest";
import sharp from "sharp";

import {
  acquireMedicineAnalysisSubmission,
  medicineAnalysisSchema,
  type MedicineAnalysis,
} from "@/lib/medicine-analysis";
import {
  analyzeMedicineImage,
  validateMedicineImage,
} from "@/server/ai/medicine-analyzer";
import { getOpenRouterEnvironment } from "@/server/validation/env";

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
  process.env.OPENROUTER_API_KEY ??= "unit-test-key";
});

afterEach(() => {
  vi.unstubAllGlobals();
});

function jsonResponse(text: string, status = 200) {
  return new Response(
    JSON.stringify({
      choices: [{ message: { content: text }, finish_reason: "stop" }],
    }),
    { status, headers: { "Content-Type": "application/json" } },
  );
}

async function validatedImage() {
  return {
    bytes: await sharp({ create: { width: 8, height: 8, channels: 3, background: "white" } }).png().toBuffer(),
    mimeType: "image/png" as const,
  };
}

describe("medicine image validation", () => {
  it.each([
    ["image/jpeg", "label.jpeg", "jpeg"],
    ["image/png", "label.png", "png"],
    ["image/webp", "label.webp", "webp"],
  ] as const)("accepts a valid %s image", async (mimeType, name, format) => {
    const validImage = await sharp({ create: { width: 8, height: 8, channels: 3, background: "white" } })[format]().toBuffer();
    const validated = await validateMedicineImage(new File([new Uint8Array(validImage)], name, { type: mimeType }));
    expect(validated.mimeType).toBe(mimeType);
    expect(validated.bytes).toEqual(validImage);
  });

  it("rejects an empty image", async () => {
    const file = new File([], "empty.png", { type: "image/png" });
    await expect(validateMedicineImage(file)).rejects.toMatchObject({
      status: 422,
    });
  });

  it("rejects files with an image signature but invalid image data", async () => {
    const file = new File([new Uint8Array([137, 80, 78, 71, 13, 10, 26, 10])], "broken.png", { type: "image/png" });
    await expect(validateMedicineImage(file)).rejects.toMatchObject({ status: 422 });
  });

  it("resizes large images to a bounded JPEG before provider submission", async () => {
    const largePng = await sharp({ create: { width: 2200, height: 1200, channels: 3, background: "white" } }).png().toBuffer();
    const image = await validateMedicineImage(new File([new Uint8Array(largePng)], "large.png", { type: "image/png" }));
    expect(image.mimeType).toBe("image/jpeg");
    const dimensions = await sharp(image.bytes).metadata();
    expect(dimensions.width).toBeLessThanOrEqual(2000);
    expect(dimensions.height).toBeLessThanOrEqual(2000);
  });
});

describe("OpenRouter server configuration", () => {
  it("loads the API key and defaults the model server-side", () => {
    expect(getOpenRouterEnvironment()).toMatchObject({
      OPENROUTER_API_KEY: expect.any(String),
      OPENROUTER_MODEL: "nvidia/nemotron-3.5-super-vl:free",
    });
  });
});

describe("OpenRouter medicine analysis", () => {
  it("sends image bytes to OpenRouter and validates a structured response", async () => {
    const fetchMock = vi.fn().mockResolvedValue(jsonResponse(JSON.stringify(report)));
    vi.stubGlobal("fetch", fetchMock);

    const image = await validatedImage();
    const result = await analyzeMedicineImage(image);
    const [url, init] = fetchMock.mock.calls[0] as [string, RequestInit];
    const payload = JSON.parse(String(init.body));

    expect(url).toBe("https://openrouter.ai/api/v1/chat/completions");
    expect(url).not.toContain("unit-test-key");
    expect(new Headers(init.headers).get("authorization")).toBe("Bearer unit-test-key");
    expect(payload.model).toBe("nvidia/nemotron-3.5-super-vl:free");
    expect(payload.max_tokens).toBe(500);
    expect(payload.reasoning).toEqual({ enabled: false });
    expect(payload.messages[1].content[1].image_url.url).toBe(`data:image/png;base64,${image.bytes.toString("base64")}`);
    expect(payload.response_format.json_schema.schema).toBeTruthy();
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

    const result = await analyzeMedicineImage(await validatedImage());
    expect(result.identificationSuccessful).toBe(false);
    expect(result.identification.medicineName).toBeNull();
    expect(result.identification.confidence).toBe("low");
    expect(result.uses).toEqual([]);
  });

  it.each(["not json", JSON.stringify({ identification: { confidence: "high" } })])(
    "rejects invalid OpenRouter response data",
    async (modelText) => {
      vi.stubGlobal(
        "fetch",
        vi.fn().mockResolvedValue(jsonResponse(modelText)),
      );
      await expect(analyzeMedicineImage(await validatedImage())).rejects.toMatchObject({
        status: 503,
      });
    },
  );

  it("converts provider HTTP failures to a safe application error", async () => {
    vi.stubGlobal(
      "fetch",
      vi.fn().mockResolvedValue(jsonResponse("private provider detail", 500)),
    );
    await expect(analyzeMedicineImage(await validatedImage())).rejects.toMatchObject({
      status: 503,
      message: "Medicine analysis is temporarily unavailable. Please try again.",
    });
  });

  it("does not retry rate limits", async () => {
    const fetchMock = vi.fn().mockResolvedValue(jsonResponse("secret provider detail", 429));
    vi.stubGlobal("fetch", fetchMock);
    await expect(analyzeMedicineImage(await validatedImage())).rejects.toMatchObject({ status: 429 });
    expect(fetchMock).toHaveBeenCalledTimes(1);
    expect(fetchMock.mock.calls[0]?.[1]?.headers).toBeDefined();
  });

  it.each([
    [401, 503],
    [402, 503],
    [400, 502],
  ])("maps provider HTTP %i to a safe app status", async (providerStatus, appStatus) => {
    vi.stubGlobal("fetch", vi.fn().mockResolvedValue(jsonResponse("private provider response", providerStatus)));
    await expect(analyzeMedicineImage(await validatedImage())).rejects.toMatchObject({
      status: appStatus,
      message: expect.not.stringContaining("private provider response"),
    });
  });

  it("does not retry request timeouts", async () => {
    const timeout = new DOMException("internal timeout detail", "TimeoutError");
    const fetchMock = vi.fn().mockRejectedValue(timeout);
    vi.stubGlobal("fetch", fetchMock);
    await expect(analyzeMedicineImage(await validatedImage())).rejects.toMatchObject({ status: 504 });
    expect(fetchMock).toHaveBeenCalledTimes(1);
  });

  it("retries one transient server failure and then accepts a valid response", async () => {
    const fetchMock = vi.fn()
      .mockResolvedValueOnce(jsonResponse("temporary provider detail", 503))
      .mockResolvedValueOnce(jsonResponse(JSON.stringify(report)));
    vi.stubGlobal("fetch", fetchMock);
    expect((await analyzeMedicineImage(await validatedImage())).identificationSuccessful).toBe(true);
    expect(fetchMock).toHaveBeenCalledTimes(2);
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
