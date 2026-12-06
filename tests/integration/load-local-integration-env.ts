import { loadEnvConfig } from "@next/env";

export function loadLocalIntegrationEnv(): void {
  const environment = process.env as Record<string, string | undefined>;
  const previousNodeEnv = environment["NODE_ENV"];
  environment["NODE_ENV"] = "development";
  loadEnvConfig(process.cwd(), true);
  if (previousNodeEnv) environment["NODE_ENV"] = previousNodeEnv;
  else delete environment["NODE_ENV"];
}
