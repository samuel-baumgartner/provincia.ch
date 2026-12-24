import Link from "next/link";
import type { OriginCounts, OriginFilter } from "@/lib/perf-reports";

/** Chooses whose sessions a page shows. Test runs are hidden unless asked for. */
export default function OriginTabs({
  path,
  active,
  origins,
}: {
  path: string;
  active: OriginFilter;
  origins: OriginCounts;
}) {
  const tabs: [OriginFilter, string, number][] = [
    ["played", "Real play", origins.player + origins.team],
    ["player", "Players", origins.player],
    ["team", "Our own play", origins.team],
    ["test", "Automated tests", origins.test],
  ];
  return (
    <nav className="flex flex-wrap gap-2" aria-label="Whose sessions">
      {tabs.map(([id, label, count]) => (
        <Link
          key={id}
          href={id === "played" ? path : `${path}?show=${id}`}
          aria-current={id === active ? "page" : undefined}
          className={`rounded-lg border px-3 py-1.5 text-sm transition ${
            id === active
              ? "border-cyan-500/40 bg-cyan-500/20 text-cyan-100"
              : "border-neutral-800 text-neutral-400 hover:border-neutral-600 hover:text-neutral-100"
          }`}
        >
          {label} <span className="font-mono text-xs opacity-70">{count}</span>
        </Link>
      ))}
    </nav>
  );
}
