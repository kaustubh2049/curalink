import mongoose, { Model, Schema, Types } from "mongoose";

export interface IAssessmentShare {
  assessmentId: Types.ObjectId;
  patientId: Types.ObjectId;
  clinicianId: Types.ObjectId;
  grantedAt: Date;
  revokedAt?: Date;
}

const AssessmentShareSchema = new Schema<IAssessmentShare>({
  assessmentId: { type: Schema.Types.ObjectId, ref: "Assessment", required: true },
  patientId: { type: Schema.Types.ObjectId, ref: "User", required: true },
  clinicianId: { type: Schema.Types.ObjectId, ref: "User", required: true },
  grantedAt: { type: Date, default: Date.now, required: true },
  revokedAt: Date,
}, { timestamps: true, strict: "throw" });

AssessmentShareSchema.index({ assessmentId: 1, clinicianId: 1 }, { unique: true });
AssessmentShareSchema.index({ patientId: 1, revokedAt: 1 });

export default (mongoose.models.AssessmentShare as Model<IAssessmentShare> | undefined)
  ?? mongoose.model<IAssessmentShare>("AssessmentShare", AssessmentShareSchema);
