# CuraLink Phase 2 — Required Source Code

Source retrieval report. Application source files were not changed to produce this document.

## Database Models

### `src/server/models/User.ts`

```ts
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

  role: UserRole;
  onboardingStatus: OnboardingStatus;
  status: UserStatus;

  privacyNoticeVersion?: string;
  privacyNoticeAcceptedAt?: Date;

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

    privacyNoticeVersion: String,
    privacyNoticeAcceptedAt: Date,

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

const User: Model<IUser> =
  mongoose.models.User || mongoose.model<IUser>("User", UserSchema);

export default User;
```

### `src/server/models/PatientProfile.ts`

```ts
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
```

### `src/server/models/ClinicianProfile.ts`

```ts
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
  credentialExpiresAt?: Date;
}

export interface IClinicianProfile {
  userId: Types.ObjectId;

  displayName: string;
  specialty: string;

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

    displayName: {
      type: String,
      required: true,
      trim: true,
      maxlength: 100,
    },

    specialty: {
      type: String,
      required: true,
      trim: true,
    },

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
```

## Validation

### `src/server/validation/schemas.ts`

```ts
import { z } from "zod";

export const patientRegistrationSchema = z
  .object({
    privacyNoticeVersion: z.string().trim().min(1).max(50),
  })
  .strict();

export const clinicianRegistrationSchema = z
  .object({
    privacyNoticeVersion: z.string().trim().min(1).max(50),
    displayName: z.string().trim().min(2).max(100),
    specialty: z.string().trim().min(2).max(100),
    licenseType: z.string().trim().min(2).max(50),
    licenseNumber: z.string().trim().min(2).max(100),
    licenseJurisdiction: z.string().trim().min(2).max(100),
  })
  .strict();
```

### `src/server/validation/request.ts`

```ts
import { z } from "zod";
import { AppError } from "@/server/errors";

export async function readValidatedJson<TSchema extends z.ZodType>(
  request: Request,
  schema: TSchema,
  maxBytes = 32_768,
): Promise<z.infer<TSchema>> {
  const contentType = request.headers.get("content-type") ?? "";
  if (!contentType.toLowerCase().includes("application/json")) {
    throw new AppError(
      "VALIDATION_ERROR",
      "Content-Type must be application/json.",
      422,
    );
  }

  const contentLength = request.headers.get("content-length");
  if (contentLength && Number(contentLength) > maxBytes) {
    throw new AppError(
      "VALIDATION_ERROR",
      "Request body is too large.",
      413,
    );
  }

  let body: unknown;
  try {
    body = await request.json();
  } catch {
    throw new AppError("VALIDATION_ERROR", "Malformed JSON body.", 400);
  }

  return schema.parse(body);
}
```

## Database Configuration

### `src/server/db/mongodb.ts`

```ts
import mongoose from "mongoose";
import { getServerEnvironment } from "@/server/validation/env";

interface MongooseCache {
  conn: typeof mongoose | null;
  promise: Promise<typeof mongoose> | null;
}

declare global {
  var mongooseCache: MongooseCache | undefined;
}

const cached: MongooseCache = global.mongooseCache ?? {
  conn: null,
  promise: null,
};

global.mongooseCache = cached;

async function connectDB(): Promise<typeof mongoose> {
  if (cached.conn && mongoose.connection.readyState === 1) {
    return cached.conn;
  }

  if (!cached.promise) {
    let mongoUri: string;
    try {
      mongoUri = getServerEnvironment().MONGODB_URI;
    } catch {
      throw new Error("MONGODB_URI is not configured.");
    }

    cached.promise = mongoose.connect(mongoUri, {
      bufferCommands: false,
    });
  }

  try {
    cached.conn = await cached.promise;
  } catch (error) {
    cached.promise = null;
    throw error;
  }

  return cached.conn;
}

export default connectDB;
```

### `src/server/db/indexes.ts`

```ts
import connectDB from "./mongodb";

import User from "../models/User";
import PatientProfile from "../models/PatientProfile";
import ClinicianProfile from "../models/ClinicianProfile";

/**
 * Creates indexes declared in our Mongoose schemas.
 *
 * This function is intended only for explicit development use.
 * Production indexes will be managed through reviewed migrations.
 */
export async function createDevelopmentIndexes(): Promise<void> {
  if (process.env.NODE_ENV === "production") {
    throw new Error("Development index creation is disabled in production.");
  }

  await connectDB();

  await Promise.all([
    User.createIndexes(),
    PatientProfile.createIndexes(),
    ClinicianProfile.createIndexes(),
  ]);

  console.log("Development database indexes created successfully.");
}
```

## Authentication

### `src/server/auth/config.ts`

```ts
import type { NextAuthOptions } from "next-auth";
import GoogleProvider from "next-auth/providers/google";

import { provisionGoogleUser } from "./provision-user";
import { getAuthEnvironment } from "@/server/validation/env";

export const authOptions: NextAuthOptions = {
  providers: [
    GoogleProvider({
      clientId: process.env.GOOGLE_CLIENT_ID ?? "",
      clientSecret: process.env.GOOGLE_CLIENT_SECRET ?? "",
    }),
  ],

  session: {
    strategy: "jwt",
    maxAge: 30 * 24 * 60 * 60,
  },

  secret: process.env.NEXTAUTH_SECRET,

  cookies: {
    sessionToken: {
      name:
        process.env.NODE_ENV === "production"
          ? "__Secure-next-auth.session-token"
          : "next-auth.session-token",
      options: {
        httpOnly: true,
        sameSite: "lax",
        path: "/",
        secure: process.env.NODE_ENV === "production",
      },
    },
  },

  callbacks: {
    async signIn({ user, profile }) {
      getAuthEnvironment();
      const googleSubject =
        typeof profile?.sub === "string" ? profile.sub : undefined;
      const emailVerified =
        "email_verified" in (profile ?? {}) &&
        (profile as { email_verified?: unknown }).email_verified === true;

      if (!googleSubject || !emailVerified || !user.email || !user.name) {
        return false;
      }

      return provisionGoogleUser({
        googleSubject,
        email: user.email,
        name: user.name,
        image: user.image ?? undefined,
      });
    },

    async jwt({ token, account }) {
      if (account?.provider === "google") {
        token.googleSubject = account.providerAccountId;
      }

      return token;
    },

    async session({ session, token }) {
      if (session.user && token.googleSubject) {
        session.user.id = token.googleSubject;
        session.user.googleSubject = token.googleSubject;
      }

      return session;
    },
  },
};
```

### `src/server/auth/provision-user.ts`

```ts
import User from "@/server/models/User";
import connectDB from "@/server/db/mongodb";
interface GoogleUserInput {
  googleSubject: string;
  email: string;
  name: string;
  image?: string;
}

export async function provisionGoogleUser(
  input: GoogleUserInput,
): Promise<boolean> {
  await connectDB();
  const email = input.email.trim().toLowerCase();

  try {
    const existingUser = await User.findOne({
      googleSubject: input.googleSubject,
    });

    if (existingUser) {
      await User.updateOne(
        { _id: existingUser._id },
        { $set: { name: input.name.trim(), image: input.image } },
      );
      return true;
    }

    const emailOwner = await User.findOne({ email });

    // Never automatically link different Google identities
    // just because they share an email address.
    if (emailOwner) {
      return false;
    }

    await User.create({
      googleSubject: input.googleSubject,
      email,
      name: input.name.trim(),
      image: input.image,
      role: "unassigned",
      onboardingStatus: "incomplete",
      status: "active",
    });

    return true;
  } catch (error) {
    // A concurrent registration may have created the same
    // Google identity or email. Do not silently link accounts.
    if (
      typeof error === "object" &&
      error !== null &&
      "code" in error &&
      error.code === 11000
    ) {
      const existingUser = await User.findOne({
        googleSubject: input.googleSubject,
      });

      return Boolean(existingUser);
    }

    throw error;
  }
}
```

## Existing API

### `src/app/api/v1/me/route.ts`

```ts
import { NextResponse } from "next/server";
import { requireUser } from "@/server/auth/guards";
import { errorResponse, getCorrelationId } from "@/server/errors";

export async function GET(request: Request) {
  const correlationId = getCorrelationId(request);
  try {
    const user = await requireUser();
    return NextResponse.json(
      {
        success: true,
        correlationId,
        data: {
          id: user._id.toString(),
          email: user.email,
          name: user.name,
          role: user.role,
          onboardingStatus: user.onboardingStatus,
          status: user.status,
        },
      },
      { status: 200 },
    );
  } catch (error) {
    return errorResponse(error, correlationId);
  }
}
```

## Project Configuration

### `package.json`

```json
{
  "name": "curalink",
  "version": "0.1.0",
  "private": true,
  "scripts": {
    "dev": "next dev --turbopack",
    "build": "next build --turbopack",
    "start": "next start",
    "lint": "eslint",
    "test": "vitest run",
    "test:watch": "vitest",
    "typecheck": "tsc --noEmit",
    "db:indexes:dev": "tsx scripts/create-dev-indexes.ts",
    "db:check-transactions": "tsx scripts/check-mongo-transactions.ts"
  },
  "dependencies": {
    "mongoose": "^9.13.1",
    "next": "15.5.29",
    "next-auth": "^4.24.15",
    "react": "19.1.0",
    "react-dom": "19.1.0",
    "zod": "^4.6.7"
  },
  "devDependencies": {
    "@eslint/eslintrc": "^3",
    "@tailwindcss/postcss": "^4",
    "@types/node": "^20",
    "@types/react": "^19",
    "@types/react-dom": "^19",
    "eslint": "^9",
    "eslint-config-next": "15.5.29",
    "mongodb-memory-server": "^11.4.0",
    "tailwindcss": "^4",
    "tsx": "^4.23.15",
    "typescript": "^5",
    "vitest": "^3.2.4"
  }
}
```

### `tsconfig.json`

```json
{
  "compilerOptions": {
    "target": "ES2017",
    "lib": ["dom", "dom.iterable", "esnext"],
    "allowJs": true,
    "skipLibCheck": true,
    "strict": true,
    "noEmit": true,
    "esModuleInterop": true,
    "module": "esnext",
    "moduleResolution": "bundler",
    "resolveJsonModule": true,
    "isolatedModules": true,
    "jsx": "preserve",
    "incremental": true,
    "plugins": [
      {
        "name": "next"
      }
    ],
    "paths": {
      "@/*": ["./src/*"]
    }
  },
  "include": ["next-env.d.ts", "**/*.ts", "**/*.tsx", ".next/types/**/*.ts"],
  "exclude": ["node_modules"]
}
```

## MongoDB Transaction Support

**Not verified.** The project’s transaction-check command was blocked because `MONGODB_TEST_URI` was not configured. That command uses an isolated test database, so its result does not establish whether the currently configured MongoDB deployment supports transactions.
