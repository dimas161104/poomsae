import type { NextConfig } from "next";

const nextConfig: NextConfig = {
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
