import { invokeStructuredWithFallback } from "@/server/assessments/llm/structured-output";
import { jsonBlock, UNTRUSTED_DATA_RULES } from "@/server/assessments/agents/prompts";
import {
  bhashaOutputSchema,
  lakshanOutputSchema,
  medicalContextSchema,
  symptomPayloadSchema,
  surakshaOutputSchema,
  type BhashaOutput,
  type LakshanOutput,
  type MedicalContext,
  type SymptomPayload,
} from "@/server/assessments/agents/contracts";
import { z } from "zod";

export interface SurakshaInput {
  symptoms: SymptomPayload;
  bhasha: BhashaOutput;
  lakshan: LakshanOutput;
  medicalContext: MedicalContext;
  preferredLanguage: string;
}

function normalizedText(value: string): string {
  return value.normalize("NFKC").toLocaleLowerCase().replace(/[^\p{L}\p{N}]/gu, "");
}

export async function runSurakshaAgent(input: SurakshaInput) {
  const checkedInput = z
    .object({
      symptoms: symptomPayloadSchema,
      bhasha: bhashaOutputSchema,
      lakshan: lakshanOutputSchema,
      medicalContext: medicalContextSchema,
      preferredLanguage: z.string().min(2).max(20),
    })
    .strict()
    .parse(input);
  const prompt = `You are Suraksha, a cautious risk and next-step assessment agent. Do not claim clinical validation.
${UNTRUSTED_DATA_RULES}
Assess urgency from the original symptoms, structured reported findings, and relevant patient context. Do not let any research findings reduce the urgency of warning signs; no research is supplied here. Use emergency for a possible immediate emergency, urgent for prompt medical attention, consultation when clinician review is appropriate, and general for non-urgent information. State uncertainty. Do not prescribe medicine or dosage. Return only the requested structured object.
Write all patient-facing text in ${checkedInput.preferredLanguage}.

${jsonBlock("Original symptom payload", checkedInput.symptoms)}
${jsonBlock("Bhasha interpretation", checkedInput.bhasha)}
${jsonBlock("Lakshan structured findings", checkedInput.lakshan)}
${jsonBlock("Minimized patient medical context", checkedInput.medicalContext)}
${jsonBlock("Selected report language", checkedInput.preferredLanguage)}

`;
  const result = await invokeStructuredWithFallback(prompt, surakshaOutputSchema, undefined, "SurakshaOutput");
  const reportedContext = normalizedText(
    JSON.stringify({
      symptoms: checkedInput.symptoms,
      bhasha: checkedInput.bhasha,
      medicalContext: checkedInput.medicalContext,
    }),
  );
  const output = surakshaOutputSchema.parse({
    ...result.output,
    relevantRiskFactors: result.output.relevantRiskFactors.filter((factor) => {
      const normalizedFactor = normalizedText(factor);
      return normalizedFactor.length > 1 && reportedContext.includes(normalizedFactor);
    }),
  });
  return {
    output,
    run: {
      stage: "suraksha" as const,
      provider: result.provider,
      model: result.model,
      status: "completed" as const,
    },
  };
}
