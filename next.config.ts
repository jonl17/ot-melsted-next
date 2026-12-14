import type { NextConfig } from "next";

const nextConfig: NextConfig = {
  env: {
    // Preview builds only (T-225): lets ?hero=full|split show a sample video on the
    // first slide. Empty on production, so that code never runs there.
    NEXT_PUBLIC_HERO_FIXTURE: process.env.VERCEL_ENV === "preview" ? "1" : "",
  },
};

export default nextConfig;
