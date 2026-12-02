import { NextResponse } from "next/server";

import { AppError, errorResponse, getCorrelationId } from "@/server/errors";
import { getConfiguredPrivacyNotice } from "@/server/privacy-notice";
import { PRIVACY_NOTICE_UNAVAILABLE_MESSAGE } from "@/lib/privacy-notice";

export async function GET(request: Request) {
  const correlationId = getCorrelationId(request);

  try {
    const notice = getConfiguredPrivacyNotice();
    if (!notice) {
      throw new AppError(
        "DEPENDENCY_UNAVAILABLE",
        PRIVACY_NOTICE_UNAVAILABLE_MESSAGE,
        503,
      );
    }

    return NextResponse.json(
      { success: true, correlationId, data: notice },
      { status: 200 },
    );
  } catch (error) {
    return errorResponse(error, correlationId);
  }
}
