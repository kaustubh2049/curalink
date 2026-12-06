import { z } from "zod";

import { researchSourceSchema } from "@/server/assessments/agents/contracts";

export const reportSchema = z.object({
  summary: z.string().min(1).max(3000),
  possibleExplanations: z.array(
    z.object({
      name: z.string().min(1).max(200),
      reason: z.string().min(1).max(800),
    }).strict(),
  ).max(10),
  urgency: z.enum(["emergency", "urgent", "routine"]),
  urgencyReason: z.string().min(1).max(1500),
  warningSigns: z.array(z.string().min(1).max(300)).max(20),
  recommendations: z.array(z.string().min(1).max(500)).max(20),
  disclaimer: z.string().min(1).max(1000),
  researchStatus: z.enum(["available", "empty", "unavailable", "skipped"]).optional(),
  researchSources: z.array(researchSourceSchema).max(5).optional(),
}).strict();

export type AssessmentReport = z.infer<typeof reportSchema>;
