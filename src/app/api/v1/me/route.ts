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
