import mongoose, { Model, Schema, Types } from "mongoose";

export type ResearchDocumentStatus = "uploading" | "processing" | "indexed" | "failed";
export interface IResearchDocument {
  clinicianId: Types.ObjectId;
  ragDocumentId: string;
  originalName: string;
  storageReference: string;
  fileSize: number;
  pageCount: number;
  mimeType: "application/pdf";
  status: ResearchDocumentStatus;
  chunkCount: number;
  embeddingModel: string;
  uploadedAt: Date;
  indexedAt?: Date;
  processingError?: string;
}

const ResearchDocumentSchema = new Schema<IResearchDocument>({
  clinicianId: { type: Schema.Types.ObjectId, ref: "User", required: true },
  ragDocumentId: { type: String, required: true, unique: true, maxlength: 64 },
  originalName: { type: String, required: true, maxlength: 255 },
  storageReference: { type: String, required: true, maxlength: 255, select: false },
  fileSize: { type: Number, required: true, min: 1 },
  pageCount: { type: Number, required: true, min: 0, default: 0 },
  mimeType: { type: String, enum: ["application/pdf"], required: true },
  status: { type: String, enum: ["uploading", "processing", "indexed", "failed"], required: true },
  chunkCount: { type: Number, default: 0, min: 0 },
  embeddingModel: { type: String, default: "qwen3-embedding:0.6b", maxlength: 100 },
  uploadedAt: { type: Date, required: true, default: Date.now },
  indexedAt: Date,
  processingError: { type: String, maxlength: 300 },
}, { timestamps: true, strict: "throw" });
ResearchDocumentSchema.index({ clinicianId: 1, uploadedAt: -1 });

export default (mongoose.models.ResearchDocument as Model<IResearchDocument> | undefined)
  ?? mongoose.model<IResearchDocument>("ResearchDocument", ResearchDocumentSchema);
