import type { Metadata } from "next";
import SiteFooter from "@/components/SiteFooter";

export const metadata: Metadata = {
  title: "Privacy | Provincia",
  description: "What the Provincia website and game collect, and how to turn it off.",
};

export default function PrivacyPage() {
  return (
    <main className="min-h-screen bg-background text-foreground">
      <section className="mx-auto max-w-3xl px-6 py-16 md:py-24">
        <p className="text-xs font-semibold uppercase tracking-[0.3em] text-cypress">Privacy</p>
        <h1 className="mt-3 font-display text-4xl font-semibold leading-tight tracking-tight text-stone">
          What we collect
        </h1>

        <h2 className="mt-10 font-display text-2xl font-semibold text-stone">
          Game performance reports
        </h2>
        <p className="mt-4 leading-relaxed text-stone-muted">
          The game records one anonymous performance report per play session and sends it in the
          background the next time you start the game, so slow frames can be found and fixed.
          Unsent reports wait on your computer (at most five) and are deleted once sent. A report
          contains frame times, basic hardware details
          (operating system, CPU, GPU, memory, display settings) and the size of your colony when a
          slow frame happened. It contains no personal data: no name, account, file paths or save
          contents, only a random install ID created on your computer. Your IP address is not
          stored. You can turn the reports off at any time in the game&apos;s settings; turning them
          back on creates a new random ID.
        </p>

        <h2 className="mt-10 font-display text-2xl font-semibold text-stone">This website</h2>
        <p className="mt-4 leading-relaxed text-stone-muted">
          The site counts downloads per platform and by coarse source (for example &ldquo;reddit&rdquo;),
          remembered in your browser&apos;s session storage rather than a cookie, and uses Vercel
          Analytics for anonymous page views.
        </p>
      </section>
      <SiteFooter />
    </main>
  );
}
