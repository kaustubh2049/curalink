import mongoose, { Model, Schema, Types } from "mongoose";

export interface IPatientDataShare { patientId: Types.ObjectId; clinicianId: Types.ObjectId; profileShared: boolean; recordsShared: boolean; grantedAt: Date; revokedAt?: Date; }
const PatientDataShareSchema = new Schema<IPatientDataShare>({
  patientId: { type: Schema.Types.ObjectId, ref: "User", required: true },
  clinicianId: { type: Schema.Types.ObjectId, ref: "User", required: true },
  profileShared: { type: Boolean, default: false, required: true },
  recordsShared: { type: Boolean, default: false, required: true },
  grantedAt: { type: Date, default: Date.now, required: true },
  revokedAt: Date,
}, { timestamps: true, strict: "throw" });
PatientDataShareSchema.index({ patientId: 1, clinicianId: 1 }, { unique: true });
PatientDataShareSchema.index({ clinicianId: 1, revokedAt: 1 });
export default (mongoose.models.PatientDataShare as Model<IPatientDataShare> | undefined)
  ?? mongoose.model<IPatientDataShare>("PatientDataShare", PatientDataShareSchema);
