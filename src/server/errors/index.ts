import { NextResponse } from "next/server";
import { ZodError } from "zod";

export type ErrorCode =
  | "VALIDATION_ERROR"
  | "UNAUTHENTICATED"
  | "FORBIDDEN"
  | "NOT_FOUND"
  | "CONFLICT"
  | "RATE_LIMITED"
  | "DEPENDENCY_UNAVAILABLE"
  | "INTERNAL_ERROR";

export class AppError extends Error {
  constructor(
    public readonly code: ErrorCode,
    message: string,
    public readonly status: number,
    public readonly fields?: Record<string, string[]>,
  ) {
    super(message);
  }
}

export function getCorrelationId(request: Request): string {
  const supplied = request.headers.get("x-correlation-id");
  if (supplied && /^[A-Za-z0-9._-]{8,128}$/.test(supplied)) {
    return supplied;
  }
  return crypto.randomUUID();
}

export function errorResponse(
  error: unknown,
  correlationId: string,
): NextResponse {
  if (error instanceof ZodError) {
    const fields: Record<string, string[]> = {};
    for (const issue of error.issues) {
      const key = issue.path.join(".") || "body";
      fields[key] ??= [];
      fields[key].push(issue.message);
    }
    return NextResponse.json(
      {
        success: false,
        code: "VALIDATION_ERROR",
        message: "Invalid request.",
        correlationId,
        fieldErrors: fields,
      },
      { status: 422 },
    );
  }

  if (error instanceof AppError) {
    return NextResponse.json(
      {
        success: false,
        code: error.code,
        message: error.message,
        correlationId,
        ...(error.fields ? { fieldErrors: error.fields } : {}),
      },
      { status: error.status },
    );
  }

  return NextResponse.json(
    {
      success: false,
      code: "INTERNAL_ERROR",
      message: "An unexpected error occurred.",
      correlationId,
    },
    { status: 500 },
  );
}
