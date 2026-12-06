import { NextResponse } from "next/server";

import { requireRole } from "@/server/auth/guards";
import { MAX_MEDICINE_IMAGE_BYTES } from "@/lib/medicine-analysis";
import { AppError, errorResponse, getCorrelationId } from "@/server/errors";
import {
  analyzeMedicineImage,
  validateMedicineImage,
} from "@/server/ai/medicine-analyzer";

export async function POST(request: Request) {
  const correlationId = getCorrelationId(request);

  try {
    await requireRole(["patient"]);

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

    return NextResponse.json({
      success: true,
      correlationId,
      data: analysis,
    });
  } catch (error) {
    return errorResponse(error, correlationId);
  }
}
