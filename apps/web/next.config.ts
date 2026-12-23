import type { NextConfig } from "next";

const nextConfig: NextConfig = {
  cacheComponents: true,
  partialPrefetching: true,
  serverExternalPackages: ["@electric-sql/pglite", "pg"],
  async rewrites() {
    const gateway = process.env.GATEWAY_URL?.replace(/\/$/, "");
    if (!gateway) return [];
    return {
      beforeFiles: [
        { source: "/api/catalog", destination: `${gateway}/api/catalog` },
        { source: "/api/products/:path*", destination: `${gateway}/api/products/:path*` },
        { source: "/api/categories", destination: `${gateway}/api/categories` },
        { source: "/api/stock", destination: `${gateway}/api/stock` },
      ],
    };
  },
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
