import type { NextConfig } from "next";

const isGithubPages = process.env.GITHUB_PAGES === "true";
const basePath = isGithubPages ? (process.env.NEXT_PUBLIC_BASE_PATH || "") : "";

const nextConfig: NextConfig = {
  ...(isGithubPages
    ? {
        output: "export",
        trailingSlash: true,
        images: {
          unoptimized: true,
        },
        ...(basePath ? { basePath, assetPrefix: basePath } : {}),
      }
    : {}),
  allowedDevOrigins: [
    "**.run.app",
    "*.run.app",
    "**.google.com",
    "*.google.com",
    "**.googleusercontent.com",
    "*.googleusercontent.com",
    "**.usercontent.goog",
    "*.usercontent.goog",
  ],
};

export default nextConfig;
