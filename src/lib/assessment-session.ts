const DRAFT_KEY_PREFIX = "curalink:assessment-draft:v1:";
const ACTIVE_ASSESSMENT_KEY_PREFIX = "curalink:active-assessment:v1:";

let storageWarningShown = false;

function getSessionStorage(): Storage | null {
  if (typeof window === "undefined") {
    return null;
  }

  try {
    return window.sessionStorage;
  } catch {
    if (!storageWarningShown) {
      console.warn("Assessment session storage is unavailable in this tab.");
      storageWarningShown = true;
    }
    return null;
  }
}

function warnStorageFailure(): void {
  if (!storageWarningShown) {
    console.warn("Assessment session data could not be saved in this tab.");
    storageWarningShown = true;
  }
}

export function readAssessmentDraft(userId: string): unknown {
  const storage = getSessionStorage();
  if (!storage) {
    return null;
  }

  const key = `${DRAFT_KEY_PREFIX}${userId}`;
  let stored: string | null;
  try {
    stored = storage.getItem(key);
  } catch {
    warnStorageFailure();
    return null;
  }
  if (!stored) {
    return null;
  }

  try {
    return JSON.parse(stored);
  } catch {
    try {
      storage.removeItem(key);
    } catch {
      warnStorageFailure();
    }
    warnStorageFailure();
    return null;
  }
}

export function saveAssessmentDraft(
  userId: string,
  draft: object,
): void {
  const storage = getSessionStorage();
  if (!storage) {
    return;
  }

  try {
    const serialized = JSON.stringify(draft);
    if (serialized === undefined) {
      warnStorageFailure();
      return;
    }
    storage.setItem(`${DRAFT_KEY_PREFIX}${userId}`, serialized);
  } catch {
    warnStorageFailure();
  }
}

export function clearAssessmentDraft(userId: string): void {
  const storage = getSessionStorage();
  if (!storage) {
    return;
  }

  try {
    storage.removeItem(`${DRAFT_KEY_PREFIX}${userId}`);
  } catch {
    warnStorageFailure();
  }
}

export function readActiveAssessmentId(userId: string): string | null {
  const storage = getSessionStorage();
  if (!storage) {
    return null;
  }

  try {
    const assessmentId = storage.getItem(
      `${ACTIVE_ASSESSMENT_KEY_PREFIX}${userId}`,
    );
    if (assessmentId && /^[a-f\d]{24}$/i.test(assessmentId)) {
      return assessmentId;
    }
    if (assessmentId) {
      storage.removeItem(`${ACTIVE_ASSESSMENT_KEY_PREFIX}${userId}`);
    }
  } catch {
    warnStorageFailure();
  }

  return null;
}

export function saveActiveAssessmentId(
  userId: string,
  assessmentId: string,
): void {
  const storage = getSessionStorage();
  if (!storage) {
    return;
  }

  try {
    storage.setItem(
      `${ACTIVE_ASSESSMENT_KEY_PREFIX}${userId}`,
      assessmentId,
    );
  } catch {
    warnStorageFailure();
  }
}

export function clearPatientAssessmentSession(userId: string): void {
  clearAssessmentDraft(userId);
  const storage = getSessionStorage();
  if (!storage) {
    return;
  }

  try {
    storage.removeItem(`${ACTIVE_ASSESSMENT_KEY_PREFIX}${userId}`);
  } catch {
    warnStorageFailure();
  }
}
