import { defineConfig } from "@neon/config/v1";

export default defineConfig({
  // NutriQ only uses the Postgres database, through its own API. Keep dataApi off: it would publish the tables over
  // HTTP, and they have no row-level security because the API decides who sees what.
  auth: false,
  dataApi: false,
  aiGateway: false,
  buckets: {
    // "private" is the default; use "public_read" for anonymous reads
    uploads: { access: "private" },
  },
  // Branch policy: per-branch tuning
  branch: (branch) => {
    if (branch.isDefault) {
      // Default branch: no overrides, uses project defaults
      return {};
    }
    if (!branch.exists) {
      // New non-default branches: auto-expire
      // Run `neon checkout <name>` to create a new branch with these settings
      return { ttl: "7d" };
    }
    // Existing branch: no changes
    return {};
  },
});
