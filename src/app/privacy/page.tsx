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
          The game sends an anonymous report during and at the end of a play session, so that slow
          frames can be found and fixed and we can see where players get stuck. A report contains frame times, basic hardware details
          (operating system or browser, CPU, GPU, memory, display settings), how long you played, and
          what happened in the colony: tutorial steps, goals, buildings placed, battles and the size
          of your colony. It contains no personal data: no name, account, file paths or save
          contents, only a random install ID created on your computer. Your IP address is not
          stored. You can turn the reports off at any time in the game&apos;s settings; turning them
          back on creates a new random ID.
        </p>

        <h2 className="mt-10 font-display text-2xl font-semibold text-stone">
          Continue on another device
        </h2>
        <p className="mt-4 leading-relaxed text-stone-muted">
          Your colonies are saved on your own device. Only when you choose &ldquo;Continue on another
          device&rdquo; does the game send one colony to this website. It is encrypted before it is
          sent. Only the code or link you are shown can open it, and that code is never sent to us, so
          we cannot read your colony. It is deleted after 24 hours. If you save the colony as a file
          instead, nothing is sent.
        </p>

        <h2 className="mt-10 font-display text-2xl font-semibold text-stone">This website</h2>
        <p className="mt-4 leading-relaxed text-stone-muted">
          The page of the browser version counts how often it is opened, how often the game is
          started and how often a colony is reached, on phones and on computers. These are daily
          totals that say nothing about you. The site counts downloads per platform and by coarse source (for example &ldquo;reddit&rdquo;),
          remembered in your browser&apos;s session storage rather than a cookie, and uses Vercel
          Analytics for anonymous page views.
        </p>
      </section>
      <SiteFooter />
    </main>
  );
}
