import { afterAll, afterEach, beforeAll, beforeEach, describe, expect, it, vi } from "vitest";
import mongoose from "mongoose";
import { MongoMemoryServer } from "mongodb-memory-server";

const mocks = vi.hoisted(() => ({ requireRole: vi.fn(), analyzeMedicineImage: vi.fn(), connectDB: vi.fn() }));
vi.mock("@/server/auth/guards", () => ({ requireRole: mocks.requireRole }));
vi.mock("@/server/db/mongodb", () => ({ default: mocks.connectDB }));
vi.mock("@/server/ai/medicine-analyzer", async (importOriginal) => {
  const actual = await importOriginal<typeof import("@/server/ai/medicine-analyzer")>();
  return { ...actual, analyzeMedicineImage: mocks.analyzeMedicineImage };
});

import { POST as analyzeMedicine } from "@/app/api/v1/medicine-analyzer/analyze/route";
import { GET as getMedicineHistory } from "@/app/api/v1/medicine-analyzer/history/route";
import { DELETE as deleteMedicineHistory, GET as getMedicineHistoryItem } from "@/app/api/v1/medicine-analyzer/history/[recordId]/route";
import MedicineAnalysisHistory from "@/server/models/MedicineAnalysisHistory";
import { AppError } from "@/server/errors";
import type { MedicineAnalysis } from "@/lib/medicine-analysis";
import sharp from "sharp";

const report: MedicineAnalysis = {
  identification: { medicineName: "Test medicine", brandName: null, genericName: "Test ingredient", activeIngredients: ["Test ingredient"], strength: "Visible test strength", formulation: "Tablet", confidence: "high", identifiedInformation: ["The test label is readable."], uncertainInformation: [], uncertainties: [] },
  uses: ["Test-only general information."], dosageInformation: { labelInstructions: null, generalReference: null, foodTiming: null, timingAndFrequency: null, notes: [] },
  sideEffects: { common: [], serious: [] }, precautions: [], interactions: [], storageInstructions: [], medicalWarnings: [], identificationSuccessful: true, disclaimer: "Test disclaimer.",
};
let mongo: MongoMemoryServer;
const patientId = new mongoose.Types.ObjectId();

beforeAll(async () => { mongo = await MongoMemoryServer.create(); await mongoose.connect(mongo.getUri()); });
beforeEach(async () => {
  await MedicineAnalysisHistory.deleteMany({});
  mocks.connectDB.mockResolvedValue(undefined);
  mocks.requireRole.mockReset(); mocks.analyzeMedicineImage.mockReset();
});
afterEach(() => { mocks.requireRole.mockReset(); mocks.analyzeMedicineImage.mockReset(); });
afterAll(async () => { await mongoose.disconnect(); await mongo.stop(); });

function requestWithFile(file?: File, requestId?: string) {
  const formData = new FormData(); if (file) formData.append("image", file);
  const headers = requestId ? { "x-analysis-request-id": requestId } : undefined;
  return new Request("http://localhost/api/v1/medicine-analyzer/analyze", { method: "POST", body: formData, headers });
}
async function pngFile() {
  const bytes = await sharp({ create: { width: 8, height: 8, channels: 3, background: "white" } }).png().toBuffer();
  return new File([new Uint8Array(bytes)], "medicine.png", { type: "image/png" });
}
function patient() { mocks.requireRole.mockResolvedValue({ role: "patient", _id: patientId }); }

describe("Medicine Analyzer persistence and patient-owned history", () => {
  it("persists successful structured analysis without changing the response contract", async () => {
    patient(); mocks.analyzeMedicineImage.mockResolvedValue(report);
    const response = await analyzeMedicine(requestWithFile(await pngFile()));
    const body = await response.json();
    expect(response.status).toBe(200);
    expect(body.data.identification.medicineName).toBe("Test medicine");
    expect(body.history.id).toBeTruthy();
    expect(await MedicineAnalysisHistory.countDocuments({ patientId })).toBe(1);
  });

  it("does not create a history record when Gemini fails", async () => {
    patient(); mocks.analyzeMedicineImage.mockRejectedValue(new AppError("DEPENDENCY_UNAVAILABLE", "Medicine analysis is temporarily unavailable. Please try again.", 503));
    expect((await analyzeMedicine(requestWithFile(await pngFile()))).status).toBe(503);
    expect(await MedicineAnalysisHistory.countDocuments({ patientId })).toBe(0);
  });

  it("rejects missing and spoofed images before analysis", async () => {
    patient();
    expect((await analyzeMedicine(requestWithFile())).status).toBe(422);
    const invalid = new File(["not an image"], "medicine.png", { type: "image/png" });
    expect((await analyzeMedicine(requestWithFile(invalid))).status).toBe(422);
    expect(mocks.analyzeMedicineImage).not.toHaveBeenCalled();
  });

  it("returns an idempotent saved result when a submission is retried", async () => {
    patient();
    const saved = await MedicineAnalysisHistory.create({ patientId, requestId: "synthetic-request-retry", analysis: report });
    const response = await analyzeMedicine(requestWithFile(await pngFile(), "synthetic-request-retry"));
    expect(response.status).toBe(200);
    expect((await response.json()).history.id).toBe(saved._id.toString());
    expect(mocks.analyzeMedicineImage).not.toHaveBeenCalled();
  });

  it("lists, opens, and deletes a patient's history", async () => {
    patient();
    const saved = await MedicineAnalysisHistory.create({ patientId, requestId: "synthetic-history-entry", analysis: report });
    const listing = await getMedicineHistory(new Request("http://localhost/api/v1/medicine-analyzer/history"));
    expect((await listing.json()).data).toHaveLength(1);
    const context = { params: Promise.resolve({ recordId: saved._id.toString() }) };
    const detail = await getMedicineHistoryItem(new Request("http://localhost"), context);
    expect((await detail.json()).data.analysis.identification.medicineName).toBe("Test medicine");
    expect((await deleteMedicineHistory(new Request("http://localhost"), context)).status).toBe(200);
    expect(await MedicineAnalysisHistory.countDocuments({ patientId })).toBe(0);
  });

  it("prevents another patient from reading or deleting an entry", async () => {
    patient();
    const saved = await MedicineAnalysisHistory.create({ patientId: new mongoose.Types.ObjectId(), requestId: "synthetic-other-owner", analysis: report });
    const context = { params: Promise.resolve({ recordId: saved._id.toString() }) };
    expect((await getMedicineHistoryItem(new Request("http://localhost"), context)).status).toBe(404);
    expect((await deleteMedicineHistory(new Request("http://localhost"), context)).status).toBe(404);
    expect(await MedicineAnalysisHistory.exists({ _id: saved._id })).toBeTruthy();
  });
});
