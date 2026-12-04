import { z } from "zod";

export const reportSchema = z.object({
  summary: z.string(),
  possibleExplanations: z.array(
    z.object({
      name: z.string(),
      reason: z.string(),
    }),
  ),
  urgency: z.enum(["emergency", "urgent", "routine"]),
  urgencyReason: z.string(),
  warningSigns: z.array(z.string()),
  recommendations: z.array(z.string()),
  disclaimer: z.string(),
});

export type AssessmentReport = z.infer<typeof reportSchema>;
