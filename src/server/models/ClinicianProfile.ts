import mongoose, { Schema, Model, Types } from "mongoose";

export type VerificationStatus =
  | "pending"
  | "approved"
  | "rejected"
  | "suspended";

interface IWeeklyAvailability {
  weekday: number;
  startTime: string;
  endTime: string;
  timezone: string;
  slotDurationMinutes: number;
  effectiveFrom?: Date;
  effectiveUntil?: Date;
}

interface IApprovalMetadata {
  verifierUserId?: Types.ObjectId;
  registryChecked?: string;
  checkedAt?: Date;
  decision?: "approved" | "rejected" | "suspended";
  reasonCode?: string;
  rejectionReason?: string;
  credentialExpiresAt?: Date;
}

export interface IClinicianProfile {
  userId: Types.ObjectId;
  completionStatus: "incomplete" | "complete";
  displayName: string;
  qualification?: string;
  specialty: string;
  clinicName?: string;
  clinicAddress?: string;
  contactPhone?: string;
  consultationTypes: ("online" | "offline")[];

  licenseType: string;
  licenseNumber: string;
  licenseJurisdiction: string;

  verificationStatus: VerificationStatus;
  approvalMetadata?: IApprovalMetadata;

  experienceYears?: number;
  bio?: string;

  feeMinor?: number;
  currency: string;

  weeklyAvailability: IWeeklyAvailability[];

  directoryVisibility: boolean;
  createdAt: Date;
  updatedAt: Date;
}

const WeeklyAvailabilitySchema = new Schema<IWeeklyAvailability>(
  {
    weekday: {
      type: Number,
      required: true,
      min: 0,
      max: 6,
    },
    startTime: {
      type: String,
      required: true,
    },
    endTime: {
      type: String,
      required: true,
    },
    timezone: {
      type: String,
      required: true,
    },
    slotDurationMinutes: {
      type: Number,
      required: true,
      min: 1,
    },
    effectiveFrom: Date,
    effectiveUntil: Date,
  },
  { _id: false },
);

const ApprovalMetadataSchema = new Schema<IApprovalMetadata>(
  {
    verifierUserId: {
      type: Schema.Types.ObjectId,
      ref: "User",
    },
    registryChecked: String,
    checkedAt: Date,
    decision: {
      type: String,
      enum: ["approved", "rejected", "suspended"],
    },
    reasonCode: String,
    rejectionReason: { type: String, maxlength: 1000 },
    credentialExpiresAt: Date,
  },
  { _id: false },
);

const ClinicianProfileSchema = new Schema<IClinicianProfile>(
  {
    userId: {
      type: Schema.Types.ObjectId,
      ref: "User",
      required: true,
      unique: true,
    },
    completionStatus: {
      type: String,
      enum: ["incomplete", "complete"],
      default: "incomplete",
      required: true,
    },

    displayName: {
      type: String,
      required: true,
      trim: true,
      maxlength: 100,
    },

    qualification: { type: String, trim: true, maxlength: 200 },

    specialty: {
      type: String,
      required: true,
      trim: true,
    },

    clinicName: { type: String, trim: true, maxlength: 200 },
    clinicAddress: { type: String, trim: true, maxlength: 500 },
    contactPhone: { type: String, trim: true, maxlength: 40 },
    consultationTypes: { type: [String], enum: ["online", "offline"], default: ["online", "offline"] },

    licenseType: {
      type: String,
      required: true,
    },

    licenseNumber: {
      type: String,
      required: true,
      trim: true,
    },

    licenseJurisdiction: {
      type: String,
      required: true,
      trim: true,
    },

    verificationStatus: {
      type: String,
      enum: ["pending", "approved", "rejected", "suspended"],
      default: "pending",
      required: true,
    },

    approvalMetadata: {
      type: ApprovalMetadataSchema,
      default: undefined,
    },

    experienceYears: {
      type: Number,
      min: 0,
      max: 80,
    },

    bio: {
      type: String,
      maxlength: 2000,
    },

    feeMinor: {
      type: Number,
      min: 0,
      validate: {
        validator: (value: number) => Number.isInteger(value),
        message: "Fee must be an integer in minor currency units",
      },
    },

    currency: {
      type: String,
      default: "INR",
      uppercase: true,
      minlength: 3,
      maxlength: 3,
    },

    weeklyAvailability: {
      type: [WeeklyAvailabilitySchema],
      default: [],
    },

    directoryVisibility: {
      type: Boolean,
      default: false,
    },
  },
  {
    timestamps: true,
    strict: "throw",
  },
);

// Only approved clinicians will be publicly listed.
// Authorization and publication rules will also be enforced in services.
ClinicianProfileSchema.index({
  verificationStatus: 1,
  directoryVisibility: 1,
  specialty: 1,
});

const ClinicianProfile: Model<IClinicianProfile> =
  mongoose.models.ClinicianProfile ||
  mongoose.model<IClinicianProfile>("ClinicianProfile", ClinicianProfileSchema);

export default ClinicianProfile;
