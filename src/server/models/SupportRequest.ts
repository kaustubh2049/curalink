import mongoose, { Model, Schema, Types } from "mongoose";

export interface ISupportRequest { patientId: Types.ObjectId; subject: string; message: string; status: "open" | "resolved"; response?: string; respondedBy?: Types.ObjectId; respondedAt?: Date; createdAt: Date; updatedAt: Date; }
const SupportRequestSchema = new Schema<ISupportRequest>({
  patientId: { type: Schema.Types.ObjectId, ref: "User", required: true },
  subject: { type: String, required: true, maxlength: 160 },
  message: { type: String, required: true, maxlength: 4000 },
  status: { type: String, enum: ["open", "resolved"], default: "open" },
  response: { type: String, maxlength: 4000 },
  respondedBy: { type: Schema.Types.ObjectId, ref: "User" },
  respondedAt: Date,
}, { timestamps: true, strict: "throw" });
SupportRequestSchema.index({ patientId: 1, createdAt: -1 });
SupportRequestSchema.index({ status: 1, createdAt: 1 });
export default (mongoose.models.SupportRequest as Model<ISupportRequest> | undefined)
  ?? mongoose.model<ISupportRequest>("SupportRequest", SupportRequestSchema);
