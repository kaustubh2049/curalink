import { AppError } from "@/server/errors";
import {
  PRIVACY_NOTICE_UNAVAILABLE_MESSAGE,
  type PrivacyNotice,
} from "@/lib/privacy-notice";

export function getConfiguredPrivacyNotice(): PrivacyNotice | null {
  const version = process.env.CURALINK_PRIVACY_NOTICE_VERSION?.trim();
  const text = process.env.CURALINK_PRIVACY_NOTICE_TEXT?.trim();

  if (!version || !text) {
    return null;
  }

  return { version, text };
}

export function requireConfiguredPrivacyNotice(): PrivacyNotice {
  const notice = getConfiguredPrivacyNotice();

  if (!notice) {
    throw new AppError(
      "DEPENDENCY_UNAVAILABLE",
      PRIVACY_NOTICE_UNAVAILABLE_MESSAGE,
      503,
    );
  }

  return notice;
}
