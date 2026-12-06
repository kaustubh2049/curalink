import type { AssessmentLanguage } from "@/server/assessments/agents/contracts";

export const languageSymptomExamples: Array<{
  language: AssessmentLanguage;
  symptom: string;
}> = [
  { language: "English", symptom: "I have a headache." },
  { language: "Marathi", symptom: "मला डोकेदुखी आहे." },
  { language: "Hindi", symptom: "मुझे सिरदर्द है।" },
  { language: "Tamil", symptom: "எனக்கு தலைவலி உள்ளது." },
  { language: "Telugu", symptom: "నాకు తలనొప్పి ఉంది." },
  { language: "Bengali", symptom: "আমার মাথা ব্যথা করছে।" },
  { language: "Gujarati", symptom: "મને માથાનો દુખાવો છે." },
  { language: "Kannada", symptom: "ನನಗೆ ತಲೆನೋವು ಇದೆ." },
  { language: "Malayalam", symptom: "എനിക്ക് തലവേദനയുണ്ട്." },
  { language: "Punjabi", symptom: "ਮੈਨੂੰ ਸਿਰ ਦਰਦ ਹੈ।" },
  { language: "Urdu", symptom: "مجھے سر درد ہے۔" },
];
