import { NextResponse } from "next/server";

import { requireUser } from "@/server/auth/guards";
import PatientProfile from "@/server/models/PatientProfile";
import ClinicianProfile from "@/server/models/ClinicianProfile";
import { errorResponse, getCorrelationId } from "@/server/errors";
import { AI_PROCESSING_CONSENT_VERSION } from "@/lib/ai-consent";
import {
  calculateClinicianProfileCompletionStatus,
  calculatePatientProfileCompletionStatus,
} from "@/server/profiles/completion";

export async function GET(request: Request) {
  const correlationId = getCorrelationId(request);

  try {
    const user = await requireUser();

    let profile = null;

    if (user.role === "patient") {
      const patientProfile = await PatientProfile.findOne({
        userId: user._id,
      }).lean();

      if (patientProfile) {
        profile = {
          type: "patient",
          locale: patientProfile.locale,
          region: patientProfile.region,
          medicalContext: patientProfile.medicalContext,
          completionStatus: calculatePatientProfileCompletionStatus(
            patientProfile,
          ),
        };
      }
    }

    if (user.role === "clinician") {
      const clinicianProfile = await ClinicianProfile.findOne({
        userId: user._id,
      }).lean();

      if (clinicianProfile) {
        profile = {
          type: "clinician",
          displayName: clinicianProfile.displayName,
          qualification: clinicianProfile.qualification,
          specialty: clinicianProfile.specialty,
          clinicName: clinicianProfile.clinicName,
          clinicAddress: clinicianProfile.clinicAddress,
          contactPhone: clinicianProfile.contactPhone,
          consultationTypes: clinicianProfile.consultationTypes,
          licenseType: clinicianProfile.licenseType,
          licenseNumber: clinicianProfile.licenseNumber,
          licenseJurisdiction: clinicianProfile.licenseJurisdiction,
          verificationStatus: clinicianProfile.verificationStatus,
          experienceYears: clinicianProfile.experienceYears,
          bio: clinicianProfile.bio,
          feeMinor: clinicianProfile.feeMinor,
          currency: clinicianProfile.currency,
          weeklyAvailability: clinicianProfile.weeklyAvailability,
          directoryVisibility: clinicianProfile.directoryVisibility,
          completionStatus: calculateClinicianProfileCompletionStatus(
            clinicianProfile,
          ),
        };
      }
    }

    const acceptedAt = user.aiProcessingConsentAcceptedAt?.getTime() ?? 0;
    const revokedAt = user.aiProcessingConsentRevokedAt?.getTime() ?? 0;
    const aiProcessingConsent = {
      accepted:
        acceptedAt > revokedAt &&
        user.aiProcessingConsentVersion === AI_PROCESSING_CONSENT_VERSION,
      version: user.aiProcessingConsentVersion ?? null,
    };

    return NextResponse.json(
      {
        success: true,
        correlationId,
        data: {
          id: user._id.toString(),
          email: user.email,
          name: user.name,
          image: user.image,
          role: user.role,
          onboardingStatus: user.onboardingStatus,
          status: user.status,
          profile,
          aiProcessingConsent,
        },
      },
      { status: 200 },
    );
  } catch (error) {
    return errorResponse(error, correlationId);
  }
}
