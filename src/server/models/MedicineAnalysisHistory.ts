import mongoose, { Model, Schema, Types } from "mongoose";
import type { MedicineAnalysis } from "@/lib/medicine-analysis";

export interface IMedicineAnalysisHistory {
  patientId: Types.ObjectId;
  requestId: string;
  analysis: MedicineAnalysis;
  createdAt: Date;
}

const MedicineAnalysisHistorySchema = new Schema<IMedicineAnalysisHistory>({
  patientId: { type: Schema.Types.ObjectId, ref: "User", required: true },
  requestId: { type: String, required: true, maxlength: 64 },
  analysis: { type: Schema.Types.Mixed, required: true },
}, { timestamps: { createdAt: true, updatedAt: false }, strict: "throw" });
MedicineAnalysisHistorySchema.index({ patientId: 1, createdAt: -1 });
MedicineAnalysisHistorySchema.index({ patientId: 1, requestId: 1 }, { unique: true });

export default (mongoose.models.MedicineAnalysisHistory as Model<IMedicineAnalysisHistory> | undefined)
  ?? mongoose.model<IMedicineAnalysisHistory>("MedicineAnalysisHistory", MedicineAnalysisHistorySchema);
