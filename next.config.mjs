/** @type {import('next').NextConfig} */
const config = {
  outputFileTracingIncludes: {
    "/api/chat": ["./.racehooks/*.json"],
    "/api/timing": ["./.racehooks/*.json"],
  },
  reactStrictMode: true,
  devIndicators: false,
  allowedDevOrigins: process.env.CODEX_PREVIEW_HOST
    ? [process.env.CODEX_PREVIEW_HOST]
    : [],
};

export default config;
