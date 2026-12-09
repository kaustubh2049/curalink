import { NextResponse } from "next/server";
import connectDB from "@/server/db/mongodb";
import { requireRole } from "@/server/auth/guards";
import MedicineAnalysisHistory from "@/server/models/MedicineAnalysisHistory";
import { errorResponse, getCorrelationId } from "@/server/errors";

export async function GET(request: Request) {
  const correlationId = getCorrelationId(request);
  try {
    const patient = await requireRole(["patient"]);
    await connectDB();
    const page = Math.max(1, Number(new URL(request.url).searchParams.get("page") ?? 1));
    const items = await MedicineAnalysisHistory.find({ patientId: patient._id })
      .select("analysis.identification analysis.identificationSuccessful createdAt")
      .sort({ createdAt: -1 }).skip((page - 1) * 50).limit(50).lean();
    return NextResponse.json({ success: true, correlationId, data: items.map((item) => ({
      id: item._id.toString(), createdAt: item.createdAt,
      identification: item.analysis.identification,
      identificationSuccessful: item.analysis.identificationSuccessful,
    })) });
  } catch (error) { return errorResponse(error, correlationId); }
}
