import mongoose, { Model, Schema, Types } from "mongoose";

export interface IAssessmentReview {
  assessmentId: Types.ObjectId;
  patientId: Types.ObjectId;
  clinicianId: Types.ObjectId;
  notes: string;
  status: "in_progress" | "completed";
  completedAt?: Date;
  createdAt: Date;
  updatedAt: Date;
}

const AssessmentReviewSchema = new Schema<IAssessmentReview>({
  assessmentId: { type: Schema.Types.ObjectId, ref: "Assessment", required: true },
  patientId: { type: Schema.Types.ObjectId, ref: "User", required: true },
  clinicianId: { type: Schema.Types.ObjectId, ref: "User", required: true },
  notes: { type: String, default: "", maxlength: 5000 },
  status: { type: String, enum: ["in_progress", "completed"], default: "in_progress" },
  completedAt: Date,
}, { timestamps: true, strict: "throw" });

AssessmentReviewSchema.index({ assessmentId: 1, clinicianId: 1 }, { unique: true });
AssessmentReviewSchema.index({ clinicianId: 1, status: 1, updatedAt: -1 });

export default (mongoose.models.AssessmentReview as Model<IAssessmentReview> | undefined)
  ?? mongoose.model<IAssessmentReview>("AssessmentReview", AssessmentReviewSchema);
