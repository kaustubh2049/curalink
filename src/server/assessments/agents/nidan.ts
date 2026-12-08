import { z } from "zod";

import { reportSchema } from "@/server/ai/assessment-report";
import { jsonBlock, UNTRUSTED_DATA_RULES, withoutFields } from "@/server/assessments/agents/prompts";
import {
  lakshanOutputSchema,
  researchSourceSchema,
  shodhOutputSchema,
  surakshaOutputSchema,
  symptomPayloadSchema,
  type LakshanOutput,
  type ShodhOutput,
  type SurakshaOutput,
  type SymptomPayload,
} from "@/server/assessments/agents/contracts";
import { invokeStructuredWithFallback } from "@/server/assessments/llm/structured-output";

export interface NidanInput {
  symptoms: SymptomPayload;
  inputLanguage: string;
  preferredLanguage: string;
  lakshan: LakshanOutput;
  shodh: ShodhOutput;
  suraksha: SurakshaOutput;
}

export const nidanOutputSchema = reportSchema.omit({
  researchSources: true,
  researchStatus: true,
}).extend({
  disclaimer: z.string().min(1).max(1000),
});
const baseReportSchema = z
  .object({
    summary: z.string().min(1).max(3000),
    possibleExplanations: z
      .array(z.object({ name: z.string().min(1).max(200), reason: z.string().min(1).max(800) }).strict())
      .max(10),
    urgency: z.enum(["emergency", "urgent", "routine"]),
    urgencyReason: z.string().min(1).max(1500),
    warningSigns: z.array(z.string().min(1).max(300)).max(20),
    recommendations: z.array(z.string().min(1).max(500)).max(20),
    disclaimer: z.string().min(1).max(2201),
    researchStatus: z.enum(["available", "empty", "unavailable", "skipped"]).optional(),
    researchSources: z.array(researchSourceSchema).max(5).optional(),
  })
  .strict();

function urgencyRank(urgency: SurakshaOutput["urgency"]): number {
  if (urgency === "emergency") return 3;
  if (urgency === "urgent") return 2;
  if (urgency === "consultation") return 1;
  return 0;
}

function mapUrgency(
  urgency: SurakshaOutput["urgency"],
): "emergency" | "urgent" | "routine" {
  if (urgency === "emergency") return "emergency";
  if (urgency === "urgent") return "urgent";
  return "routine";
}

function dedupe(values: string[], max: number): string[] {
  const seen = new Set<string>();
  return values
    .map((value) => value.trim())
    .filter((value) => {
      const key = value.toLocaleLowerCase();
      if (!value || seen.has(key)) return false;
      seen.add(key);
      return true;
    })
    .slice(0, max);
}

export async function runNidanAgent(input: NidanInput) {
  const checkedInput = z
    .object({
      symptoms: symptomPayloadSchema,
      inputLanguage: z.string().min(2).max(20),
      preferredLanguage: z.string().min(2).max(20),
      lakshan: lakshanOutputSchema,
      shodh: shodhOutputSchema,
      suraksha: surakshaOutputSchema,
    })
    .strict()
    .parse(input);
  const shodhSummary = {
    status: checkedInput.shodh.status,
    query: checkedInput.shodh.query,
    evidenceSummary: checkedInput.shodh.evidenceSummary,
    message: checkedInput.shodh.message,
    sources: checkedInput.shodh.sources.map((source) => withoutFields(source, ["abstract"])),
  };
  const lakshanSummary = withoutFields(checkedInput.lakshan, ["researchSearchTerms"]);
  const prompt = `You are Nidan, the final report aggregation agent. Never state a confirmed diagnosis.
${UNTRUSTED_DATA_RULES}
Synthesize only the validated stage results below. Write the entire report in ${checkedInput.preferredLanguage}. Possible explanations must remain possibilities, not diagnoses. Do not add facts or citations absent from the stage results. If Shodh is empty, unavailable, or skipped, do not imply literature support and say so briefly where relevant. Preserve the Suraksha urgency: never downgrade it. Do not prescribe medicine or dosage. Keep the summary to two or three concise sentences and include at most three distinct possible explanations with short reasons. Preserve all material emergency warnings and escalation instructions. Add only warnings or recommendations not already covered by Suraksha; use empty arrays when there are no additional items. Include uncertainty and an informational disclaimer. Return only the existing patient report fields.

${jsonBlock("Original patient symptom payload", checkedInput.symptoms)}
${jsonBlock("Declared input language", checkedInput.inputLanguage)}
${jsonBlock("Selected report language", checkedInput.preferredLanguage)}
${jsonBlock("Validated Lakshan result", lakshanSummary)}
${jsonBlock("Validated Shodh evidence summary and citation metadata", shodhSummary)}
${jsonBlock("Validated Suraksha result", checkedInput.suraksha)}

`;
  const result = await invokeStructuredWithFallback(prompt, nidanOutputSchema, undefined, "NidanReportOutput");
  const reportUrgency = result.output.urgency;
  const riskUrgency = mapUrgency(checkedInput.suraksha.urgency);
  const finalUrgency =
    urgencyRank(checkedInput.suraksha.urgency) >
    (reportUrgency === "emergency" ? 3 : reportUrgency === "urgent" ? 2 : 0)
      ? riskUrgency
      : reportUrgency;
  const warningSigns = dedupe(
    [...checkedInput.suraksha.warningSigns, ...result.output.warningSigns],
    20,
  );
  const recommendations = dedupe(
    [...checkedInput.suraksha.recommendedNextSteps, ...result.output.recommendations],
    20,
  );
  const output = baseReportSchema.parse({
    ...result.output,
    urgency: finalUrgency,
    urgencyReason:
      urgencyRank(checkedInput.suraksha.urgency) >=
      (result.output.urgency === "emergency" ? 3 : result.output.urgency === "urgent" ? 2 : 0)
        ? checkedInput.suraksha.urgencyRationale
        : result.output.urgencyReason,
    warningSigns,
    recommendations,
    disclaimer: dedupe(
      [result.output.disclaimer, checkedInput.suraksha.uncertaintyAndLimitations],
      2,
    ).join(" "),
    researchStatus: checkedInput.shodh.status,
    ...(checkedInput.shodh.sources.length
      ? { researchSources: checkedInput.shodh.sources }
      : {}),
  });
  return {
    output,
    run: {
      stage: "nidan" as const,
      provider: result.provider,
      model: result.model,
      status: "completed" as const,
      latencyMs: result.latencyMs,
      retryCount: result.retryCount,
      ...(result.tokenUsage ? { tokenUsage: result.tokenUsage } : {}),
    },
  };
}
