import { existsSync } from "node:fs";
import type { NextConfig } from "next";

const previewHost = process.env.PREVIEW_HOST;
/** In the starter image the packages are above the app's own folder. */
const root = existsSync("/node_modules/next") ? "/" : import.meta.dirname;

const nextConfig: NextConfig = {
  agentRules: false,
  allowedDevOrigins: previewHost ? [previewHost] : [],
  devIndicators: false,
  experimental: {
    agentUpgrade: false,
    turbopackFileSystemCacheForDev: false,
  },
  // The image leaves out sharp, which would resize pictures.
  images: { unoptimized: true },
  outputFileTracingRoot: root,
  poweredByHeader: false,
  serverExternalPackages: ["@electric-sql/pglite", "pg"],
  turbopack: {
    root,
    rules: {
      "*.css": {
        loaders: ["@tailwindcss/turbopack"],
      },
    },
  },
};

export default nextConfig;
