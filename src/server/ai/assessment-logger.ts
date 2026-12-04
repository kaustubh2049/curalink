export type AssessmentLogLevel = "INFO" | "SUCCESS" | "WARN" | "ERROR";

function getTimestamp(): string {
  const parts = new Intl.DateTimeFormat("en-CA", {
    timeZone: "Asia/Kolkata",
    year: "numeric",
    month: "2-digit",
    day: "2-digit",
    hour: "2-digit",
    minute: "2-digit",
    second: "2-digit",
    fractionalSecondDigits: 3,
    hourCycle: "h23",
  }).formatToParts(new Date());
  const values = new Map(
    parts.map(({ type, value }) => [type, value] as const),
  );

  return `${values.get("year")}-${values.get("month")}-${values.get("day")} ${values.get("hour")}:${values.get("minute")}:${values.get("second")}.${values.get("fractionalSecond")} IST`;
}

export function logAssessmentOperation(
  level: AssessmentLogLevel,
  message: string,
  assessmentId?: string,
): void {
  const assessment = assessmentId ? ` [assessment:${assessmentId}]` : "";
  console.log(`[${getTimestamp()}] [${level}]${assessment} ${message}`);
}
