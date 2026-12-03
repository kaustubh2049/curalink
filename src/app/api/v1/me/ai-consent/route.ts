import { NextResponse } from "next/server";

import { requireRole } from "@/server/auth/guards";
import { errorResponse, getCorrelationId } from "@/server/errors";
import { readValidatedJson } from "@/server/validation/request";
import { aiProcessingConsentSchema } from "@/server/validation/schemas";

export async function PUT(request: Request) {
  const correlationId = getCorrelationId(request);

  try {
    const input = await readValidatedJson(request, aiProcessingConsentSchema);

    const user = await requireRole(["patient"]);

    if (input.accepted) {
      user.aiProcessingConsentVersion = input.version;
      user.aiProcessingConsentAcceptedAt = new Date();
      user.aiProcessingConsentRevokedAt = undefined;
    } else {
      user.aiProcessingConsentRevokedAt = new Date();
    }

    await user.save();

    const hasConsent =
      Boolean(user.aiProcessingConsentAcceptedAt) &&
      (!user.aiProcessingConsentRevokedAt ||
        user.aiProcessingConsentAcceptedAt!.getTime() >
          user.aiProcessingConsentRevokedAt.getTime());

    return NextResponse.json(
      {
        success: true,
        correlationId,
        data: {
          accepted: hasConsent,
          version: user.aiProcessingConsentVersion ?? null,
        },
      },
      { status: 200 },
    );
  } catch (error) {
    return errorResponse(error, correlationId);
  }
}
