import { z } from "zod";
import { AppError } from "@/server/errors";

export async function readValidatedJson<TSchema extends z.ZodType>(
  request: Request,
  schema: TSchema,
  maxBytes = 32_768,
): Promise<z.infer<TSchema>> {
  const contentType = request.headers.get("content-type") ?? "";
  if (!contentType.toLowerCase().includes("application/json")) {
    throw new AppError(
      "VALIDATION_ERROR",
      "Content-Type must be application/json.",
      422,
    );
  }

  const contentLength = request.headers.get("content-length");
  if (contentLength && Number(contentLength) > maxBytes) {
    throw new AppError(
      "VALIDATION_ERROR",
      "Request body is too large.",
      413,
    );
  }

  let body: unknown;
  try {
    body = await request.json();
  } catch {
    throw new AppError("VALIDATION_ERROR", "Malformed JSON body.", 400);
  }

  return schema.parse(body);
}
