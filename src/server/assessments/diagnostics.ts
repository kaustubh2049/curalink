import { z } from "zod";

import { logAssessmentOperation } from "@/server/ai/assessment-logger";

function valueType(value: unknown): string {
  if (value === null) return "null";
  if (Array.isArray(value)) return "array";
  return typeof value;
}

function safePath(path: PropertyKey[]): string {
  if (!path.length) return "<root>";
  return path
    .slice(0, 8)
    .map((part) =>
      typeof part === "number"
        ? `[${part}]`
        : String(part).replace(/[^a-zA-Z0-9_$.-]/g, "?").slice(0, 60),
    )
    .join(".");
}

function valueAtPath(value: unknown, path: PropertyKey[]): unknown {
  let current = value;
  for (const part of path) {
    if (typeof current !== "object" || current === null || !(part in current)) {
      return undefined;
    }
    current = (current as Record<PropertyKey, unknown>)[part];
  }
  return current;
}

/** Logs schema metadata only; never logs validation input or provider payloads. */
export function logZodDiagnostics(
  error: z.ZodError,
  stage: string,
  schemaName: string,
  assessmentId?: string,
  input?: unknown,
): void {
  const issues = error.issues.slice(0, 8).map((issue) => {
    if (issue.code === "invalid_type") {
      const received = "input" in issue
        ? valueType(issue.input)
        : input === undefined
          ? "unavailable"
          : valueType(valueAtPath(input, issue.path));
      return `${safePath(issue.path)}: ${issue.code}; expected=${issue.expected}; received=${received}`;
    }
    if (issue.code === "unrecognized_keys") {
      return `${safePath(issue.path)}: ${issue.code}; expected=no extra keys; received=object`;
    }
    const received = "input" in issue
      ? valueType(issue.input)
      : input === undefined
        ? "unavailable"
        : valueType(valueAtPath(input, issue.path));
    return `${safePath(issue.path)}: ${issue.code}; received=${received}`;
  });
  const omitted = error.issues.length > issues.length ? `; ${error.issues.length - issues.length} more issue(s)` : "";
  logAssessmentOperation(
    "ERROR",
    `Validation diagnostics [stage:${stage}] [schema:${schemaName}] ${issues.join(" | ")}${omitted}`,
    assessmentId,
  );
}

function stringProperty(error: unknown, key: string): string | undefined {
  if (typeof error !== "object" || error === null || !(key in error)) return undefined;
  const value = (error as Record<string, unknown>)[key];
  return typeof value === "string" ? value : undefined;
}

function numberProperty(error: unknown, key: string): number | undefined {
  if (typeof error !== "object" || error === null || !(key in error)) return undefined;
  const value = (error as Record<string, unknown>)[key];
  return typeof value === "number" ? value : undefined;
}

function escapeRegex(value: string): string {
  return value.replace(/[.*+?^${}()|[\]\\]/g, "\\$&");
}

function safeProviderMessage(message: string, prompt: string): string {
  let safe = message;
  const sensitiveStrings = new Set<string>([prompt]);
  const sensitiveNumbers = new Set<string>();
  for (const match of prompt.matchAll(/"(?:\\.|[^"\\])*"/g)) {
    try {
      const parsed: unknown = JSON.parse(match[0]);
      if (typeof parsed === "string" && parsed.length >= 3) sensitiveStrings.add(parsed);
    } catch {
      // Ignore non-JSON quoted prompt fragments.
    }
  }
  for (const match of prompt.matchAll(/"[^"\r\n]+"\s*:\s*(-?\d+(?:\.\d+)?)/g)) {
    sensitiveNumbers.add(match[1]);
  }
  for (const value of [...sensitiveStrings].filter(Boolean).sort((a, b) => b.length - a.length)) {
    safe = safe.replace(new RegExp(escapeRegex(value), "gi"), "[redacted]");
  }
  for (const value of sensitiveNumbers) {
    safe = safe.replace(new RegExp(`(?<!\\d)${escapeRegex(value)}(?!\\d)`, "g"), "[redacted]");
  }
  return safe
    .replace(/\b(?:gsk_[A-Za-z0-9_-]{8,}|AIza[A-Za-z0-9_-]{20,})\b/g, "[redacted credential]")
    .replace(/(api[_-]?key|authorization)\s*[:=]\s*[^\s,;]+/gi, "$1=[redacted]")
    .replace(/[\r\n\t]+/g, " ")
    .slice(0, 500);
}

/** Logs original provider error metadata while redacting prompt-derived content. */
export function logProviderError(
  error: unknown,
  provider: string,
  stage: string,
  schemaName: string,
  prompt: string,
): void {
  const visit = (current: unknown, path: string, depth: number) => {
    if (depth > 5) return;
    if (current instanceof AggregateError) {
      current.errors.forEach((nested, index) => visit(nested, `${path}.errors[${index}]`, depth + 1));
      if (current.cause !== undefined) visit(current.cause, `${path}.cause`, depth + 1);
      return;
    }

    const name = current instanceof Error ? current.name : typeof current;
    const status = numberProperty(current, "status") ?? numberProperty(current, "statusCode");
    const code = stringProperty(current, "code");
    const message = current instanceof z.ZodError ? undefined : stringProperty(current, "message");
    const details = [
      `name=${name}`,
      ...(status === undefined ? [] : [`status=${status}`]),
      ...(code === undefined ? [] : [`code=${code.slice(0, 80)}`]),
      ...(message === undefined ? [] : [`message=${safeProviderMessage(message, prompt)}`]),
    ];
    logAssessmentOperation(
      "ERROR",
      `Provider error [provider:${provider}] [stage:${stage}] [schema:${schemaName}] [${path}] ${details.join(" ")}`,
    );
    const cause = typeof current === "object" && current !== null && "cause" in current
      ? (current as { cause?: unknown }).cause
      : undefined;
    if (cause !== undefined && cause !== current) visit(cause, `${path}.cause`, depth + 1);
  };

  visit(error, "root", 0);
}

export function isZodError(error: unknown): error is z.ZodError {
  return error instanceof z.ZodError;
}
