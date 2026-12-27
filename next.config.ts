import type { NextConfig } from "next";
import fs from "node:fs";
import path from "node:path";

// Devtalks removed in the December 2026 cleanup keep working links: each old slug
// redirects to the post it was merged into (or the index).
function devTalkRedirects() {
  const file = path.resolve(__dirname, "reports/devtalk-cleanup-2026-12.json");
  if (!fs.existsSync(file)) return [];
  const report = JSON.parse(fs.readFileSync(file, "utf8")) as {
    merged?: Record<string, string>;
    redirect?: Record<string, string>;
  };
  const targets = { ...(report.redirect ?? {}), ...(report.merged ?? {}) };
  return Object.entries(targets).map(([from, to]) => ({
    source: `/devtalk/${from}`,
    destination: to ? `/devtalk/${to}` : "/devtalk",
    permanent: true,
  }));
}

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
    // The browser game also runs on itch.io and sends its reports and feedback from there.
    const fromAnywhere = [
      { key: "Access-Control-Allow-Origin", value: "*" },
      { key: "Access-Control-Allow-Methods", value: "POST" },
      { key: "Access-Control-Allow-Headers", value: "Content-Type" },
      { key: "Access-Control-Max-Age", value: "86400" },
      { key: "Cross-Origin-Resource-Policy", value: "cross-origin" },
    ];
    return [
      { source: "/api/perf-report", headers: fromAnywhere },
      { source: "/api/feedback", headers: fromAnywhere },
      { source: "/play", headers: isolated },
      { source: "/play/:path*", headers: isolated },
      {
        source: "/play/:version/:file",
        headers: [{ key: "Cache-Control", value: "public, max-age=31536000, immutable" }],
      },
    ];
  },
  async redirects() {
    return devTalkRedirects();
  },
};

export default nextConfig;
