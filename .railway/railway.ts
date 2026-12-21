import { defineRailway, project, service } from "railway/iac";
// This repository manages only its own resources in the environment. Other
// repositories export their own partial name.
// See https://docs.railway.com/infrastructure-as-code#multi-repo-projects
export const partial = "api";
export default defineRailway(() => {
  const api = service("api", {
    build: { buildEnvironment: "V3", builder: "DOCKERFILE", dockerfilePath: "apps/api/Dockerfile", watchPatterns: ["apps/api/**", "packages/**", "pnpm-lock.yaml", "package.json", ".railway/**"] },
    healthcheck: "/api/health",
    healthcheckTimeout: 180,
    // One instance: presence, matchmaking and call presence are kept in memory.
    replicas: { "asia-southeast1-eqsg3a": 1 },
  });

  return project("playbits", {
    variables: { managed: false },
    resources: [api],
  });
});
