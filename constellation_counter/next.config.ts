import type { NextConfig } from "next";

const nextConfig: NextConfig = {
  // Activo standalone cuando armo el ZIP de Azure
  ...(process.env.CONSTELLATION_STANDALONE === "1" ? { output: "standalone" as const } : {}),
  experimental: {
    agentFeedback: true,
  },
  cacheComponents: true,
  partialPrefetching: true,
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
