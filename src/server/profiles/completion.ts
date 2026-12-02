type ProfileCompletionStatus = "incomplete" | "complete";

function isNonEmptyString(value: unknown): value is string {
  return typeof value === "string" && value.trim().length > 0;
}

export function calculatePatientProfileCompletionStatus(profile: {
  locale?: unknown;
  region?: unknown;
}): ProfileCompletionStatus {
  return isNonEmptyString(profile.locale) && isNonEmptyString(profile.region)
    ? "complete"
    : "incomplete";
}

export function calculateClinicianProfileCompletionStatus(profile: {
  displayName?: unknown;
  specialty?: unknown;
  licenseType?: unknown;
  licenseNumber?: unknown;
  licenseJurisdiction?: unknown;
}): ProfileCompletionStatus {
  const requiredFields = [
    profile.displayName,
    profile.specialty,
    profile.licenseType,
    profile.licenseNumber,
    profile.licenseJurisdiction,
  ];

  return requiredFields.every(isNonEmptyString) ? "complete" : "incomplete";
}
