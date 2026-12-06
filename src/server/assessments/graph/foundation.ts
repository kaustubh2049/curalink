import { END, START, StateGraph, StateSchema } from "@langchain/langgraph";
import { z } from "zod";

const FoundationState = new StateSchema({
  input: z.string(),
  output: z.string().default(""),
});

export interface FoundationGraphResult {
  input: string;
  output: string;
}

/** A minimal server-side graph used to verify typed state and invocation. */
export function createFoundationGraph() {
  return new StateGraph(FoundationState)
    .addNode("foundation_test", ({ input }) => ({
      output: `Processed: ${input}`,
    }))
    .addEdge(START, "foundation_test")
    .addEdge("foundation_test", END)
    .compile();
}

export async function invokeFoundationGraph(
  input: string,
): Promise<FoundationGraphResult> {
  const graph = createFoundationGraph();
  return graph.invoke({ input });
}
