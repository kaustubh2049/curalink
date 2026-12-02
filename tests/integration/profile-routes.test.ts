import {
  afterAll,
  afterEach,
  beforeAll,
  beforeEach,
  describe,
  expect,
  it,
  vi,
} from "vitest";
import mongoose from "mongoose";
import { MongoMemoryServer } from "mongodb-memory-server";

const mocks = vi.hoisted(() => ({
  requireRole: vi.fn(),
  requireUser: vi.fn(),
  connectDB: vi.fn(),
}));

vi.mock("@/server/auth/guards", () => ({
  requireRole: mocks.requireRole,
  requireUser: mocks.requireUser,
}));

vi.mock("@/server/db/mongodb", () => ({
  default: mocks.connectDB,
}));

import { PATCH as updatePatientProfile } from "@/app/api/v1/me/patient-profile/route";
import { PATCH as updateClinicianProfile } from "@/app/api/v1/me/clinician-profile/route";
import { GET as getCurrentUser } from "@/app/api/v1/me/route";
import { POST as registerPatient } from "@/app/api/v1/registration/patient/route";
import { POST as registerClinician } from "@/app/api/v1/registration/clinician/route";

import { AppError } from "@/server/errors";
import User from "@/server/models/User";
import PatientProfile from "@/server/models/PatientProfile";
import ClinicianProfile from "@/server/models/ClinicianProfile";

let mongo: MongoMemoryServer;

function patchRequest(body: unknown) {
  return new Request("http://localhost/api/v1/me/profile", {
    method: "PATCH",
    headers: {
      "Content-Type": "application/json",
    },
    body: JSON.stringify(body),
  });
}

function postRequest(path: string, body: unknown) {
  return new Request(`http://localhost${path}`, {
    method: "POST",
    headers: {
      "Content-Type": "application/json",
    },
    body: JSON.stringify(body),
  });
}

async function createUser(role: "patient" | "clinician") {
  return User.create({
    googleSubject: `google-${role}-test`,
    email: `${role}@example.com`,
    name: "Test User",
    role,
    onboardingStatus: "complete",
    status: "active",
  });
}

async function createUnassignedUser() {
  return User.create({
    googleSubject: "google-unassigned-test",
    email: "unassigned@example.com",
    name: "Test User",
    role: "unassigned",
    onboardingStatus: "incomplete",
    status: "active",
  });
}

async function createPatientProfile(userId: mongoose.Types.ObjectId) {
  return PatientProfile.create({
    userId,
    locale: "en-IN",
    medicalContext: {
      conditions: [],
      medications: [],
      allergies: [],
      surgeries: [],
      familyHistory: [],
    },
    completionStatus: "incomplete",
  });
}

async function createClinicianProfile(userId: mongoose.Types.ObjectId) {
  return ClinicianProfile.create({
    userId,
    displayName: "Dr. Test User",
    specialty: "General Medicine",
    licenseType: "Medical License",
    licenseNumber: "MED12345",
    licenseJurisdiction: "Maharashtra",
    verificationStatus: "pending",
    completionStatus: "complete",
    currency: "INR",
  });
}

async function responseBody(response: Response) {
  return response.json();
}

beforeAll(async () => {
  mongo = await MongoMemoryServer.create();

  await mongoose.connect(mongo.getUri());

  await User.createIndexes();
  await PatientProfile.createIndexes();
  await ClinicianProfile.createIndexes();
});

beforeEach(() => {
  vi.stubEnv("CURALINK_PRIVACY_NOTICE_VERSION", "test-only-v1");
  vi.stubEnv("CURALINK_PRIVACY_NOTICE_TEXT", "test-fixture");
  mocks.connectDB.mockResolvedValue(undefined);
});

afterEach(async () => {
  vi.unstubAllEnvs();
  mocks.requireRole.mockReset();
  mocks.requireUser.mockReset();
  mocks.connectDB.mockReset();

  await Promise.all([
    User.deleteMany({}),
    PatientProfile.deleteMany({}),
    ClinicianProfile.deleteMany({}),
  ]);
});

afterAll(async () => {
  await mongoose.disconnect();
  await mongo.stop();
});

describe("Patient profile PATCH", () => {
  it("updates the patient's own profile", async () => {
    const user = await createUser("patient");
    const profile = await createPatientProfile(user._id);

    mocks.requireRole.mockResolvedValue(user);

    const response = await updatePatientProfile(
      patchRequest({
        locale: "mr-IN",
        region: "Mumbai",
      }),
    );

    const body = await responseBody(response);

    expect(response.status).toBe(200);
    expect(body.success).toBe(true);
    expect(body.data.locale).toBe("mr-IN");
    expect(body.data.region).toBe("Mumbai");

    const updatedProfile = await PatientProfile.findById(profile._id);

    expect(updatedProfile?.locale).toBe("mr-IN");
    expect(updatedProfile?.region).toBe("Mumbai");
  });

  it("preserves existing medical context fields during a partial update", async () => {
    const user = await createUser("patient");

    await PatientProfile.create({
      userId: user._id,
      locale: "en-IN",
      region: "Mumbai",
      medicalContext: {
        conditions: ["Diabetes"],
        medications: ["Medicine A"],
        allergies: ["Peanuts"],
        surgeries: [],
        familyHistory: [],
      },
      completionStatus: "complete",
    });

    mocks.requireRole.mockResolvedValue(user);

    const response = await updatePatientProfile(
      patchRequest({
        medicalContext: {
          conditions: ["Asthma"],
        },
      }),
    );

    const body = await responseBody(response);

    expect(response.status).toBe(200);
    expect(body.data.medicalContext.conditions).toEqual(["Asthma"]);
    expect(body.data.medicalContext.medications).toEqual(["Medicine A"]);
    expect(body.data.medicalContext.allergies).toEqual(["Peanuts"]);
  });

  it("returns 404 when the patient profile does not exist", async () => {
    const user = await createUser("patient");

    mocks.requireRole.mockResolvedValue(user);

    const response = await updatePatientProfile(
      patchRequest({
        locale: "en-IN",
      }),
    );

    expect(response.status).toBe(404);
  });

  it("returns 401 when the user is unauthenticated", async () => {
    mocks.requireRole.mockRejectedValue(
      new AppError("UNAUTHENTICATED", "Authentication required", 401),
    );

    const response = await updatePatientProfile(
      patchRequest({
        locale: "en-IN",
      }),
    );

    expect(response.status).toBe(401);
  });

  it("returns 403 when a non-patient tries to update a patient profile", async () => {
    mocks.requireRole.mockRejectedValue(
      new AppError("FORBIDDEN", "Insufficient role permissions.", 403),
    );

    const response = await updatePatientProfile(
      patchRequest({
        region: "Mumbai",
      }),
    );

    expect(response.status).toBe(403);
  });

  it("rejects client attempts to modify protected profile fields", async () => {
    const user = await createUser("patient");
    mocks.requireRole.mockResolvedValue(user);

    const response = await updatePatientProfile(
      patchRequest({
        completionStatus: "complete",
      }),
    );

    expect(response.status).toBe(422);
  });

  it("marks the patient profile complete when locale and region are provided", async () => {
    const user = await createUser("patient");

    await PatientProfile.create({
      userId: user._id,
      completionStatus: "incomplete",
      medicalContext: {},
    });

    mocks.requireRole.mockResolvedValue(user);

    const response = await updatePatientProfile(
      patchRequest({
        locale: "en-IN",
        region: "Mumbai",
      }),
    );

    const body = await responseBody(response);

    expect(response.status).toBe(200);
    expect(body.data.completionStatus).toBe("complete");

    const profile = await PatientProfile.findOne({ userId: user._id });

    expect(profile?.completionStatus).toBe("complete");
  });

  it("keeps the patient profile incomplete when region is missing", async () => {
    const user = await createUser("patient");

    await PatientProfile.create({
      userId: user._id,
      locale: undefined,
      completionStatus: "incomplete",
      medicalContext: {},
    });

    mocks.requireRole.mockResolvedValue(user);

    const response = await updatePatientProfile(
      patchRequest({
        locale: "en-IN",
      }),
    );

    const body = await responseBody(response);

    expect(response.status).toBe(200);
    expect(body.data.completionStatus).toBe("incomplete");

    const profile = await PatientProfile.findOne({ userId: user._id });

    expect(profile?.completionStatus).toBe("incomplete");
  });

  it("keeps the patient profile incomplete when locale is missing", async () => {
    const user = await createUser("patient");

    await PatientProfile.create({
      userId: user._id,
      region: "Mumbai",
      completionStatus: "incomplete",
      medicalContext: {},
    });

    mocks.requireRole.mockResolvedValue(user);

    const response = await updatePatientProfile(
      patchRequest({
        region: "Pune",
      }),
    );

    const body = await responseBody(response);

    expect(response.status).toBe(200);
    expect(body.data.completionStatus).toBe("incomplete");

    const profile = await PatientProfile.findOne({ userId: user._id });
    expect(profile?.completionStatus).toBe("incomplete");
  });

  it("marks the patient profile incomplete when region is cleared", async () => {
    const user = await createUser("patient");

    await PatientProfile.create({
      userId: user._id,
      locale: "en-IN",
      region: "Mumbai",
      completionStatus: "complete",
      medicalContext: {},
    });

    mocks.requireRole.mockResolvedValue(user);

    const response = await updatePatientProfile(
      patchRequest({
        region: "",
      }),
    );

    const body = await responseBody(response);

    expect(response.status).toBe(200);
    expect(body.data.completionStatus).toBe("incomplete");

    const profile = await PatientProfile.findOne({ userId: user._id });

    expect(profile?.completionStatus).toBe("incomplete");
  });
});

describe("Clinician profile PATCH", () => {
  it("updates the clinician's own profile", async () => {
    const user = await createUser("clinician");
    const profile = await createClinicianProfile(user._id);

    mocks.requireRole.mockResolvedValue(user);

    const response = await updateClinicianProfile(
      patchRequest({
        displayName: "Dr. Updated Name",
        specialty: "Cardiology",
      }),
    );

    const body = await responseBody(response);

    expect(response.status).toBe(200);
    expect(body.success).toBe(true);
    expect(body.data.displayName).toBe("Dr. Updated Name");
    expect(body.data.specialty).toBe("Cardiology");

    const updatedProfile = await ClinicianProfile.findById(profile._id);

    expect(updatedProfile?.displayName).toBe("Dr. Updated Name");
    expect(updatedProfile?.specialty).toBe("Cardiology");
  });

  it("does not allow clinicians to update verification status", async () => {
    const user = await createUser("clinician");

    await createClinicianProfile(user._id);

    mocks.requireRole.mockResolvedValue(user);

    const response = await updateClinicianProfile(
      patchRequest({
        verificationStatus: "approved",
      }),
    );

    expect(response.status).toBe(422);
  });

  it("does not allow clinicians to update license information", async () => {
    const user = await createUser("clinician");
    const profile = await createClinicianProfile(user._id);

    mocks.requireRole.mockResolvedValue(user);

    const response = await updateClinicianProfile(
      patchRequest({
        licenseNumber: "ATTACKER-CONTROLLED",
      }),
    );

    expect(response.status).toBe(422);

    const unchangedProfile = await ClinicianProfile.findById(profile._id);
    expect(unchangedProfile?.licenseNumber).toBe("MED12345");
  });

  it("does not allow clinicians to update approval metadata", async () => {
    const user = await createUser("clinician");
    const profile = await createClinicianProfile(user._id);

    mocks.requireRole.mockResolvedValue(user);

    const response = await updateClinicianProfile(
      patchRequest({
        approvalMetadata: {
          verifierUserId: user._id.toString(),
          decision: "approved",
        },
      }),
    );

    expect(response.status).toBe(422);

    const unchangedProfile = await ClinicianProfile.findById(profile._id);
    expect(unchangedProfile?.verificationStatus).toBe("pending");
    expect(unchangedProfile?.approvalMetadata).toBeUndefined();
  });

  it("returns 404 when the clinician profile does not exist", async () => {
    const user = await createUser("clinician");

    mocks.requireRole.mockResolvedValue(user);

    const response = await updateClinicianProfile(
      patchRequest({
        bio: "Experienced clinician",
      }),
    );

    expect(response.status).toBe(404);
  });

  it("returns 403 when a patient tries to update a clinician profile", async () => {
    mocks.requireRole.mockRejectedValue(
      new AppError("FORBIDDEN", "Insufficient permissions", 403),
    );

    const response = await updateClinicianProfile(
      patchRequest({
        bio: "Test biography",
      }),
    );

    expect(response.status).toBe(403);
  });

  it("keeps the clinician profile complete when optional biography is updated", async () => {
    const user = await createUser("clinician");

    await createClinicianProfile(user._id);

    mocks.requireRole.mockResolvedValue(user);

    const response = await updateClinicianProfile(
      patchRequest({
        bio: "Experienced clinician with ten years of practice.",
      }),
    );

    const body = await responseBody(response);

    expect(response.status).toBe(200);
    expect(body.data.completionStatus).toBe("complete");

    const profile = await ClinicianProfile.findOne({ userId: user._id });

    expect(profile?.completionStatus).toBe("complete");
  });

  it("keeps the clinician profile complete when experience is updated", async () => {
    const user = await createUser("clinician");

    await createClinicianProfile(user._id);

    mocks.requireRole.mockResolvedValue(user);

    const response = await updateClinicianProfile(
      patchRequest({
        experienceYears: 10,
      }),
    );

    const body = await responseBody(response);

    expect(response.status).toBe(200);
    expect(body.data.completionStatus).toBe("complete");

    const profile = await ClinicianProfile.findOne({ userId: user._id });

    expect(profile?.completionStatus).toBe("complete");
  });

  it("keeps profile completion separate from clinician verification status", async () => {
    const user = await createUser("clinician");

    await createClinicianProfile(user._id);

    mocks.requireRole.mockResolvedValue(user);

    const response = await updateClinicianProfile(
      patchRequest({
        bio: "Profile information updated.",
      }),
    );

    const body = await responseBody(response);

    expect(response.status).toBe(200);
    expect(body.data.completionStatus).toBe("complete");
    expect(body.data.verificationStatus).toBe("pending");

    const profile = await ClinicianProfile.findOne({ userId: user._id });

    expect(profile?.completionStatus).toBe("complete");
    expect(profile?.verificationStatus).toBe("pending");
  });

  it("rejects malformed or empty profile updates", async () => {
    const user = await createUser("clinician");
    mocks.requireRole.mockResolvedValue(user);

    const response = await updateClinicianProfile(patchRequest({}));

    expect(response.status).toBe(422);
  });
});

describe("GET /api/v1/me", () => {
  it("returns a null profile when no role profile exists", async () => {
    const user = await createUnassignedUser();
    mocks.requireUser.mockResolvedValue(user);

    const response = await getCurrentUser(
      new Request("http://localhost/api/v1/me"),
    );
    const body = await responseBody(response);

    expect(response.status).toBe(200);
    expect(body.data.profile).toBeNull();
  });

  it("returns the patient profile and calculated completion status", async () => {
    const user = await createUser("patient");
    await PatientProfile.create({
      userId: user._id,
      locale: "en-IN",
      region: "Mumbai",
      completionStatus: "incomplete",
      medicalContext: { conditions: ["Asthma"] },
    });
    mocks.requireUser.mockResolvedValue(user);

    const response = await getCurrentUser(
      new Request("http://localhost/api/v1/me"),
    );
    const body = await responseBody(response);

    expect(response.status).toBe(200);
    expect(body.data.profile.type).toBe("patient");
    expect(body.data.profile.completionStatus).toBe("complete");
    expect(body.data.profile.medicalContext.conditions).toEqual(["Asthma"]);
  });

  it("calculates clinician completion for legacy profiles without the field", async () => {
    const user = await createUser("clinician");
    await createClinicianProfile(user._id);
    await ClinicianProfile.collection.updateOne(
      { userId: user._id },
      { $unset: { completionStatus: "" } },
    );
    mocks.requireUser.mockResolvedValue(user);

    const response = await getCurrentUser(
      new Request("http://localhost/api/v1/me"),
    );
    const body = await responseBody(response);

    expect(response.status).toBe(200);
    expect(body.data.profile.completionStatus).toBe("complete");
    expect(body.data.profile.verificationStatus).toBe("pending");
    expect(body.data.profile).not.toHaveProperty("approvalMetadata");

    const storedProfile = await ClinicianProfile.collection.findOne({
      userId: user._id,
    });
    expect(storedProfile).not.toHaveProperty("completionStatus");
  });

  it("returns incomplete for a legacy clinician missing a required field", async () => {
    const user = await createUser("clinician");
    await createClinicianProfile(user._id);
    await ClinicianProfile.collection.updateOne(
      { userId: user._id },
      {
        $unset: {
          completionStatus: "",
          licenseNumber: "",
        },
      },
    );
    mocks.requireUser.mockResolvedValue(user);

    const response = await getCurrentUser(
      new Request("http://localhost/api/v1/me"),
    );
    const body = await responseBody(response);

    expect(response.status).toBe(200);
    expect(body.data.profile.completionStatus).toBe("incomplete");
  });
});

describe("Registration", () => {
  it("registers a patient with completed user onboarding and incomplete profile", async () => {
    const user = await createUnassignedUser();
    mocks.requireUser.mockResolvedValue(user);

    const response = await registerPatient(
      postRequest("/api/v1/registration/patient", {
        privacyNoticeVersion: "test-only-v1",
      }),
    );
    const body = await responseBody(response);

    expect(response.status).toBe(201);
    expect(body.data.role).toBe("patient");

    const updatedUser = await User.findById(user._id);
    const profile = await PatientProfile.findOne({ userId: user._id });
    expect(updatedUser?.role).toBe("patient");
    expect(updatedUser?.onboardingStatus).toBe("complete");
    expect(profile?.completionStatus).toBe("incomplete");
  });

  it("registers a complete clinician profile while verification remains pending", async () => {
    const user = await createUnassignedUser();
    mocks.requireUser.mockResolvedValue(user);

    const response = await registerClinician(
      postRequest("/api/v1/registration/clinician", {
        displayName: "Dr Test User",
        specialty: "General Medicine",
        licenseType: "Medical License",
        licenseNumber: "MED12345",
        licenseJurisdiction: "Maharashtra",
        privacyNoticeVersion: "test-only-v1",
      }),
    );
    const body = await responseBody(response);

    expect(response.status).toBe(201);
    expect(body.data.role).toBe("clinician");
    expect(body.data.verificationStatus).toBe("pending");

    const updatedUser = await User.findById(user._id);
    const profile = await ClinicianProfile.findOne({ userId: user._id });
    expect(updatedUser?.role).toBe("clinician");
    expect(updatedUser?.onboardingStatus).toBe("complete");
    expect(profile?.completionStatus).toBe("complete");
    expect(profile?.verificationStatus).toBe("pending");
  });

  it("rejects registration when the user already has a role", async () => {
    const user = await createUser("patient");
    mocks.requireUser.mockResolvedValue(user);

    const response = await registerPatient(
      postRequest("/api/v1/registration/patient", {
        privacyNoticeVersion: "test-only-v1",
      }),
    );

    expect(response.status).toBe(409);
  });
});
