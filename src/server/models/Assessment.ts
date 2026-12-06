import mongoose, { Model, Schema, Types } from "mongoose";

import type { AgentRun } from "@/server/assessments/agents/contracts";

export type AssessmentStatus =
  | "pending"
  | "processing"
  | "completed"
  | "failed";

export interface IAssessmentReport {
  summary: string;
  possibleExplanations: {
    name: string;
    reason: string;
  }[];
  urgency: "emergency" | "urgent" | "routine";
  urgencyReason: string;
  warningSigns: string[];
  recommendations: string[];
  disclaimer: string;
  researchStatus?: "available" | "empty" | "unavailable" | "skipped";
  researchSources?: {
    title: string;
    authors: string[];
    journal: string;
    publicationDate: string;
    pmid: string;
    doi: string | null;
    url: string;
    abstract: string;
    relevanceSummary: string;
  }[];
}

export interface IAssessment {
  patientId: Types.ObjectId;

  symptoms: {
    primary: string;
    additional: string[];
    duration: string;
    severity: number;
    onset: "sudden" | "gradual" | "unknown";
    bodyLocation?: string;
    notes?: string;
  };

  inputLanguage: string;
  preferredLanguage: string;
  aiProvider?: "groq" | "gemini" | "ollama";
  aiModel?: string;
  agentRuns?: AgentRun[];

  status: AssessmentStatus;
  attempts: number;
  lockedAt?: Date | null;
  processingStartedAt?: Date;
  completedAt?: Date;
  lastError?: string | null;
  result?: IAssessmentReport;

  createdAt: Date;
  updatedAt: Date;
}

const AssessmentSchema = new Schema<IAssessment>(
  {
    patientId: {
      type: Schema.Types.ObjectId,
      ref: "User",
      required: true,
      index: true,
    },
    aiProvider: {
      type: String,
      enum: ["groq", "gemini", "ollama"],
    },

    aiModel: {
      type: String,
      trim: true,
    },
    agentRuns: {
      type: [Schema.Types.Mixed],
      default: undefined,
    },

    symptoms: {
      primary: { type: String, required: true, trim: true },
      additional: { type: [String], default: [] },
      duration: { type: String, required: true },
      severity: { type: Number, required: true, min: 1, max: 10 },
      onset: {
        type: String,
        enum: ["sudden", "gradual", "unknown"],
        required: true,
      },
      bodyLocation: { type: String, trim: true },
      notes: { type: String, trim: true },
    },

    inputLanguage: {
      type: String,
      required: true,
      trim: true,
    },

    preferredLanguage: {
      type: String,
      required: true,
      trim: true,
    },

    status: {
      type: String,
      enum: ["pending", "processing", "completed", "failed"],
      default: "pending",
      required: true,
    },

    attempts: {
      type: Number,
      default: 0,
    },

    lockedAt: Date,
    processingStartedAt: Date,
    completedAt: Date,
    lastError: String,

    result: {
      type: Schema.Types.Mixed,
    },
  },
  {
    timestamps: true,
    strict: "throw",
  },
);

AssessmentSchema.index({ patientId: 1, createdAt: -1 });
AssessmentSchema.index({ status: 1, createdAt: 1 });

const Assessment: Model<IAssessment> =
  mongoose.models.Assessment ||
  mongoose.model<IAssessment>("Assessment", AssessmentSchema);

export default Assessment;
