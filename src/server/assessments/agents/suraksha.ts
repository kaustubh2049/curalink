import { invokeStructuredWithFallback } from "@/server/assessments/llm/structured-output";
import { jsonBlock, UNTRUSTED_DATA_RULES } from "@/server/assessments/agents/prompts";
import {
  assessmentLanguageSchema,
  lakshanOutputSchema,
  medicalContextSchema,
  symptomPayloadSchema,
  surakshaOutputSchema,
  type AssessmentLanguage,
  type LakshanOutput,
  type MedicalContext,
  type SymptomPayload,
} from "@/server/assessments/agents/contracts";
import { z } from "zod";

export interface SurakshaInput {
  symptoms: SymptomPayload;
  lakshan: LakshanOutput;
  medicalContext: MedicalContext;
  preferredLanguage: AssessmentLanguage;
}

function normalizedText(value: string): string {
  return value.normalize("NFKC").toLocaleLowerCase().replace(/[^\p{L}\p{N}]/gu, "");
}

export async function runSurakshaAgent(input: SurakshaInput) {
  const checkedInput = z
    .object({
      symptoms: symptomPayloadSchema,
      lakshan: lakshanOutputSchema,
      medicalContext: medicalContextSchema,
      preferredLanguage: assessmentLanguageSchema,
    })
    .strict()
    .parse(input);
  const lakshanClinicalFindings = {
    structuredSymptoms: checkedInput.lakshan.structuredSymptoms,
    reportedDuration: checkedInput.lakshan.reportedDuration,
    reportedSeverity: checkedInput.lakshan.reportedSeverity,
    onset: checkedInput.lakshan.onset,
    missingInformation: checkedInput.lakshan.missingInformation,
  };
  const prompt = `You are Suraksha, a cautious risk and next-step assessment agent. Do not claim clinical validation.
${UNTRUSTED_DATA_RULES}
Assess urgency from the original symptoms, validated structured findings, and relevant patient context. Do not let any research findings reduce the urgency of warning signs; no research is supplied here. Use emergency for a possible immediate emergency, urgent for prompt medical attention, consultation when clinician review is appropriate, and general for non-urgent information. For emergency risk, include immediate emergency-care guidance in recommendedNextSteps and the applicable warning signs. Preserve every material risk and escalation instruction. Keep the rationale to one or two concise sentences; use short, distinct list items and omit repetition. State uncertainty. Do not prescribe medicine or dosage. Return only the requested structured object.
Write all patient-facing text in ${checkedInput.preferredLanguage}.

${jsonBlock("Original symptom payload", checkedInput.symptoms)}
${jsonBlock("Lakshan structured findings", lakshanClinicalFindings)}
${jsonBlock("Minimized patient medical context", checkedInput.medicalContext)}

`;
  const result = await invokeStructuredWithFallback(prompt, surakshaOutputSchema, undefined, "SurakshaOutput");
  const reportedContext = normalizedText(
    JSON.stringify({
      symptoms: checkedInput.symptoms,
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
      latencyMs: result.latencyMs,
      retryCount: result.retryCount,
      ...(result.tokenUsage ? { tokenUsage: result.tokenUsage } : {}),
    },
  };
}
