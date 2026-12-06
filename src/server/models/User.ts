import mongoose, { Schema, Model } from "mongoose";

export type UserRole =
  | "unassigned"
  | "patient"
  | "clinician"
  | "credential_verifier";

export type OnboardingStatus = "incomplete" | "complete";

export type UserStatus =
  | "active"
  | "suspended"
  | "deletion_pending"
  | "deleted";

export interface IUser {
  _id: mongoose.Types.ObjectId;
  email: string;
  name: string;
  image?: string;
  googleSubject: string;
  supabaseAuthUserId?: string;

  role: UserRole;
  onboardingStatus: OnboardingStatus;
  status: UserStatus;

  aiProcessingConsentVersion?: string;
  aiProcessingConsentAcceptedAt?: Date;
  aiProcessingConsentRevokedAt?: Date;

  createdAt: Date;
  updatedAt: Date;
}

const UserSchema = new Schema<IUser>(
  {
    email: {
      type: String,
      required: true,
      lowercase: true,
      trim: true,
    },

    name: {
      type: String,
      required: true,
      trim: true,
      maxlength: 100,
    },

    image: {
      type: String,
      trim: true,
    },

    googleSubject: {
      type: String,
      required: true,
      trim: true,
    },

    supabaseAuthUserId: {
      type: String,
      trim: true,
    },

    role: {
      type: String,
      enum: ["unassigned", "patient", "clinician", "credential_verifier"],
      default: "unassigned",
      required: true,
    },

    onboardingStatus: {
      type: String,
      enum: ["incomplete", "complete"],
      default: "incomplete",
      required: true,
    },

    status: {
      type: String,
      enum: ["active", "suspended", "deletion_pending", "deleted"],
      default: "active",
      required: true,
    },

    aiProcessingConsentVersion: String,
    aiProcessingConsentAcceptedAt: Date,
    aiProcessingConsentRevokedAt: Date,
  },
  {
    timestamps: true,
    strict: "throw",
  },
);

// Database uniqueness constraints
UserSchema.index({ email: 1 }, { unique: true });
UserSchema.index({ googleSubject: 1 }, { unique: true });
UserSchema.index({ supabaseAuthUserId: 1 }, { unique: true, sparse: true });

const User: Model<IUser> =
  mongoose.models.User || mongoose.model<IUser>("User", UserSchema);

export default User;
