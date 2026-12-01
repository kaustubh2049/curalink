type LogLevel = "debug" | "info" | "warn" | "error";

const sensitiveKeys =
  /(authorization|cookie|token|secret|password|prompt|symptom|medical|patient|diagnosis|provider)/i;

function redact(value: unknown, depth = 0): unknown {
  if (depth > 5) return "[redacted]";
  if (Array.isArray(value)) return value.map((item) => redact(item, depth + 1));
  if (value && typeof value === "object") {
    return Object.fromEntries(
      Object.entries(value as Record<string, unknown>).map(([key, item]) =>
        sensitiveKeys.test(key)
          ? [key, "[redacted]"]
          : [key, redact(item, depth + 1)],
      ),
    );
  }
  return value;
}

export function redactSensitiveData<T>(value: T): T {
  return redact(value) as T;
}

export function createLogger(context: Record<string, unknown> = {}) {
  function write(level: LogLevel, message: string, details?: unknown) {
    if (process.env.NODE_ENV === "test") return;
    const record = {
      level,
      message,
      timestamp: new Date().toISOString(),
      ...redactSensitiveData(context),
      ...(details === undefined ? {} : { details: redactSensitiveData(details) }),
    };
    if (level === "error") {
      console.error(JSON.stringify(record));
    } else if (level === "warn") {
      console.warn(JSON.stringify(record));
    } else {
      console.info(JSON.stringify(record));
    }
  }

  return {
    debug: (message: string, details?: unknown) => write("debug", message, details),
    info: (message: string, details?: unknown) => write("info", message, details),
    warn: (message: string, details?: unknown) => write("warn", message, details),
    error: (message: string, details?: unknown) => write("error", message, details),
  };
}
