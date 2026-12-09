import mongoose from "mongoose";
import { NextResponse } from "next/server";

import { requireRole } from "@/server/auth/guards";
import connectDB from "@/server/db/mongodb";
import { AppError, errorResponse, getCorrelationId } from "@/server/errors";
import MedicineAnalysisHistory from "@/server/models/MedicineAnalysisHistory";

type Context = { params: Promise<{ recordId: string }> };

export async function GET(request: Request, context: Context) {
  const correlationId = getCorrelationId(request);
  try {
    const patient = await requireRole(["patient"]);
    const { recordId } = await context.params;
    if (!mongoose.Types.ObjectId.isValid(recordId)) throw new AppError("VALIDATION_ERROR", "Invalid history record id.", 400);
    await connectDB();
    const item = await MedicineAnalysisHistory.findOne({ _id: recordId, patientId: patient._id }).lean();
    if (!item) throw new AppError("NOT_FOUND", "Medicine analysis history not found.", 404);
    return NextResponse.json({ success: true, correlationId, data: { id: item._id.toString(), createdAt: item.createdAt, analysis: item.analysis } });
  } catch (error) { return errorResponse(error, correlationId); }
}

export async function DELETE(request: Request, context: Context) {
  const correlationId = getCorrelationId(request);
  try {
    const patient = await requireRole(["patient"]);
    const { recordId } = await context.params;
    if (!mongoose.Types.ObjectId.isValid(recordId)) throw new AppError("VALIDATION_ERROR", "Invalid history record id.", 400);
    await connectDB();
    const result = await MedicineAnalysisHistory.deleteOne({ _id: recordId, patientId: patient._id });
    if (!result.deletedCount) throw new AppError("NOT_FOUND", "Medicine analysis history not found.", 404);
    return NextResponse.json({ success: true, correlationId, data: { deleted: true } });
  } catch (error) { return errorResponse(error, correlationId); }
}
