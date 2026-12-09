import { z } from "zod";

export const conversationCreateSchema = z.object({ title: z.string().trim().min(1).max(160).optional() }).strict();
export const conversationUpdateSchema = z.object({
  title: z.string().trim().min(1).max(160).optional(),
  selectedDocumentIds: z.array(z.string().regex(/^[a-f\d]{24}$/i)).max(20).optional(),
  searchScope: z.enum(["library", "selected"]).optional(),
}).strict().refine((value) => Object.keys(value).length > 0);
export const researchQuestionSchema = z.object({
  question: z.string().trim().min(3).max(1000),
  documentIds: z.array(z.string().regex(/^[a-f\d]{24}$/i)).max(20).optional(),
}).strict();
