import type { NextConfig } from "next";
import path from "node:path";

const nextConfig: NextConfig = {
  // Keep the clone folder named provincia.ch (not provinica / provinciia).
  // Opening via a typo symlink/parent path can make Turbopack resolve from the
  // wrong root and fail to find tailwindcss.
  turbopack: {
    root: path.resolve(__dirname),
  },
  // The admin pages read project files, so Next.js would pack the whole game into their server
  // functions, and Vercel refuses functions above 250 MB.
  outputFileTracingExcludes: {
    "/**": ["public/play/**/*"],
  },
  // The browser version of the game (scripts/fetch-web-game.mjs puts it into public/play).
  async rewrites() {
    return [{ source: "/play", destination: "/play/index.html" }];
  },
  async headers() {
    // Its threads need SharedArrayBuffer, which browsers only give to pages with these headers.
    const isolated = [
      { key: "Cross-Origin-Opener-Policy", value: "same-origin" },
      { key: "Cross-Origin-Embedder-Policy", value: "require-corp" },
      { key: "Cross-Origin-Resource-Policy", value: "same-origin" },
    ];
    return [
      { source: "/play", headers: isolated },
      { source: "/play/:path*", headers: isolated },
      {
        source: "/play/:version/:file",
        headers: [{ key: "Cache-Control", value: "public, max-age=31536000, immutable" }],
      },
    ];
  },
};

export default nextConfig;
