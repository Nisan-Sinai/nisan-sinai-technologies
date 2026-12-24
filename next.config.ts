import type { NextConfig } from "next";
import { securityHeaders } from "./lib/security-headers";

const nextConfig: NextConfig = {
  // Hebrew and English have separate root layouts, so a URL that matches no
  // route has no layout to render in. app/global-not-found.tsx answers it.
  experimental: { globalNotFound: true },
  async headers() {
    // Not "/:path*": the Sites build would leave the home page out.
    return [{ source: "/(.*)", headers: securityHeaders(process.env) }];
  },
};

export default nextConfig;
