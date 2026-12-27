import type { NextConfig } from "next";

const nextConfig: NextConfig = {
  // `next dev` would write its own AGENTS.md here; the instructions for agents are the root CLAUDE.md.
  agentRules: false,
  env: {
    NEXT_PUBLIC_POSTHOG_KEY:
      process.env.PUBLIC_POSTHOG_API_KEY ||
      process.env.NEXT_PUBLIC_POSTHOG_KEY ||
      "",
    NEXT_PUBLIC_POSTHOG_HOST:
      process.env.PUBLIC_POSTHOG_HOST ||
      process.env.NEXT_PUBLIC_POSTHOG_HOST ||
      "/ph",
    NEXT_PUBLIC_POSTHOG_ENABLED:
      process.env.PUBLIC_POSTHOG_ENABLED ||
      process.env.NEXT_PUBLIC_POSTHOG_ENABLED ||
      "false",
  },
  images: {
    unoptimized: true,
  },
  experimental: {
    // A `not-found.tsx` cannot cover multiple root layouts, so every missing
    // route is delegated to the dedicated global document.
    globalNotFound: true,
  },
  compiler: {
    removeConsole: process.env.NODE_ENV === "production",
  },
};

export default nextConfig;
