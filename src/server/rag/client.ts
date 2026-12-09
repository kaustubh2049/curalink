import { getRagEnvironment } from "@/server/validation/env";
import { AppError } from "@/server/errors";

export class RagServiceError extends Error {
  constructor(readonly status: number) {
    super("Research Assistant processing is unavailable.");
    this.name = "RagServiceError";
  }
}

export async function ragFetch(path: string, init: RequestInit = {}, timeoutMs = 120_000): Promise<Response> {
  const environment = getRagEnvironment();
  let response: Response;
  try {
    response = await fetch(`${environment.RAG_SERVICE_URL.replace(/\/$/, "")}${path}`, {
      ...init,
      headers: {
        authorization: `Bearer ${environment.RAG_SERVICE_TOKEN}`,
        ...init.headers,
      },
      cache: "no-store",
      signal: AbortSignal.timeout(timeoutMs),
    });
  } catch {
    throw new RagServiceError(503);
  }
  if (!response.ok) throw new RagServiceError(response.status);
  return response;
}

export function ragServiceAppError(error: unknown) {
  if (error instanceof RagServiceError && [400, 413, 415, 422].includes(error.status)) {
    return new AppError("VALIDATION_ERROR", "The PDF request could not be processed. Check the PDF file and limits.", error.status);
  }
  return error instanceof RagServiceError
    ? new AppError("DEPENDENCY_UNAVAILABLE", "Research Assistant service is unavailable. Please try again.", 503)
    : new AppError("INTERNAL_ERROR", "The research request could not be completed.", 500);
}
