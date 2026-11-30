import type { NextConfig } from "next";

const nextConfig: NextConfig = {
  /* config options here */
  // This whole app is a signed-in, per-user CRM (auth cookies + live DB
  // reads on every page) — nothing here should be statically prerendered,
  // so the experimental cache-components/PPR pipeline is switched off.
  turbopack: {
    rules: {
      "*.css": {
        loaders: ["@tailwindcss/turbopack"],
        as: "*.css",
      },
    },
  },
};

export default nextConfig;
