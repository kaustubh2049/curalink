import mongoose, { Model, Schema, Types } from "mongoose";

export interface IPatientRecord {
  patientId: Types.ObjectId;
  displayName: string;
  originalName: string;
  contentType: "application/pdf" | "image/jpeg" | "image/png";
  sizeBytes: number;
  storageName: string;
  createdAt: Date;
  updatedAt: Date;
}

const PatientRecordSchema = new Schema<IPatientRecord>({
  patientId: { type: Schema.Types.ObjectId, ref: "User", required: true, index: true },
  displayName: { type: String, required: true, trim: true, maxlength: 120 },
  originalName: { type: String, required: true, trim: true, maxlength: 180 },
  contentType: { type: String, enum: ["application/pdf", "image/jpeg", "image/png"], required: true },
  sizeBytes: { type: Number, required: true, min: 1, max: 15 * 1024 * 1024 },
  storageName: { type: String, required: true, unique: true, match: /^[a-f0-9-]{36}$/ },
}, { timestamps: true, strict: "throw" });
PatientRecordSchema.index({ patientId: 1, createdAt: -1 });

export default (mongoose.models.PatientRecord as Model<IPatientRecord> | undefined)
  ?? mongoose.model<IPatientRecord>("PatientRecord", PatientRecordSchema);
