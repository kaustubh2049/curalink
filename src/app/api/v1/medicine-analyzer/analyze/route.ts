import { NextResponse } from "next/server";
import { randomUUID } from "node:crypto";

import { requireRole } from "@/server/auth/guards";
import connectDB from "@/server/db/mongodb";
import { MAX_MEDICINE_IMAGE_BYTES } from "@/lib/medicine-analysis";
import { AppError, errorResponse, getCorrelationId } from "@/server/errors";
import {
  analyzeMedicineImage,
  validateMedicineImage,
} from "@/server/ai/medicine-analyzer";
import MedicineAnalysisHistory from "@/server/models/MedicineAnalysisHistory";

export async function POST(request: Request) {
  const correlationId = getCorrelationId(request);

  try {
    const patient = await requireRole(["patient"]);
    const requestId = request.headers.get("x-analysis-request-id") ?? randomUUID();
    if (!/^[A-Za-z0-9._:-]{8,64}$/.test(requestId)) {
      throw new AppError("VALIDATION_ERROR", "Invalid analysis request identifier.", 422);
    }
    await connectDB();
    const existing = await MedicineAnalysisHistory.findOne({ patientId: patient._id, requestId }).lean();
    if (existing) {
      return NextResponse.json({ success: true, correlationId, data: existing.analysis, history: { id: existing._id.toString(), createdAt: existing.createdAt } });
    }

    const contentType = request.headers.get("content-type") ?? "";
    if (!contentType.toLowerCase().startsWith("multipart/form-data;")) {
      throw new AppError(
        "VALIDATION_ERROR",
        "Upload the image as multipart form data.",
        422,
      );
    }

    const contentLength = Number(request.headers.get("content-length"));
    if (
      Number.isFinite(contentLength) &&
      contentLength > MAX_MEDICINE_IMAGE_BYTES + 128 * 1024
    ) {
      throw new AppError(
        "VALIDATION_ERROR",
        "Choose an image smaller than 8 MB.",
        413,
      );
    }

    let formData: FormData;
    try {
      formData = await request.formData();
    } catch {
      throw new AppError(
        "VALIDATION_ERROR",
        "The uploaded image form could not be read.",
        400,
      );
    }
    const imageValues = formData.getAll("image");
    if (imageValues.length !== 1 || !(imageValues[0] instanceof File)) {
      throw new AppError(
        "VALIDATION_ERROR",
        "Choose one medicine image to analyze.",
        422,
      );
    }

    const image = await validateMedicineImage(imageValues[0]);
    const analysis = await analyzeMedicineImage(image);
    let history;
    try {
      history = await MedicineAnalysisHistory.create({ patientId: patient._id, requestId, analysis });
    } catch (error) {
      if (!(typeof error === "object" && error !== null && "code" in error && error.code === 11000)) throw error;
      history = await MedicineAnalysisHistory.findOne({ patientId: patient._id, requestId });
      if (!history) throw error;
    }

    return NextResponse.json({
      success: true,
      correlationId,
      data: analysis,
      history: { id: history._id.toString(), createdAt: history.createdAt },
    });
  } catch (error) {
    return errorResponse(error, correlationId);
  }
}
