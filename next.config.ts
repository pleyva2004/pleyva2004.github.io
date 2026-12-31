import type { NextConfig } from "next";

// GitHub Pages build of main-dev. Unset for Vercel, which keeps the defaults.
const isStaticExport = process.env.STATIC_EXPORT === "1";

const nextConfig: NextConfig = {
  ...(isStaticExport && {
    output: "export",
    images: { unoptimized: true },
    trailingSlash: true,
    // API handlers are all route.ts, pages are all .tsx: this leaves the API out.
    pageExtensions: ["tsx", "jsx"],
  }),
};

export default nextConfig;
