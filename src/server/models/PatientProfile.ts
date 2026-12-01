import mongoose, { Schema, Model, Types } from "mongoose";

export interface IMedicalContext {
  conditions: string[];
  medications: string[];
  allergies: string[];
  surgeries: string[];
  familyHistory: string[];
}

export interface IPatientProfile {
  userId: Types.ObjectId;
  locale?: string;
  region?: string;
  medicalContext: IMedicalContext;
  completionStatus: "incomplete" | "complete";
  createdAt: Date;
  updatedAt: Date;
}

const MedicalContextSchema = new Schema<IMedicalContext>(
  {
    conditions: { type: [String], default: [] },
    medications: { type: [String], default: [] },
    allergies: { type: [String], default: [] },
    surgeries: { type: [String], default: [] },
    familyHistory: { type: [String], default: [] },
  },
  { _id: false },
);

const PatientProfileSchema = new Schema<IPatientProfile>(
  {
    userId: {
      type: Schema.Types.ObjectId,
      ref: "User",
      required: true,
      unique: true,
    },

    locale: {
      type: String,
      trim: true,
      maxlength: 20,
    },

    region: {
      type: String,
      trim: true,
      maxlength: 100,
    },

    medicalContext: {
      type: MedicalContextSchema,
      default: () => ({}),
    },

    completionStatus: {
      type: String,
      enum: ["incomplete", "complete"],
      default: "incomplete",
      required: true,
    },
  },
  {
    timestamps: true,
    strict: "throw",
  },
);

const PatientProfile: Model<IPatientProfile> =
  mongoose.models.PatientProfile ||
  mongoose.model<IPatientProfile>("PatientProfile", PatientProfileSchema);

export default PatientProfile;
 