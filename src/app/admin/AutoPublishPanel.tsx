"use client";

import { useEffect, useState } from "react";

const WORKFLOW = "samuel-baumgartner/provincia.ch/actions/workflows/marketing-publish.yml";
const EVENT_LABELS: Record<string, string> = {
  schedule: "Automatic run",
  workflow_dispatch: "Started by hand",
};

type Run = {
  id: number;
  event: string;
  status: string;
  conclusion: string | null;
  html_url: string;
  created_at: string;
};

export default function AutoPublishPanel() {
  const [runs, setRuns] = useState<Run[]>([]);
  const [loading, setLoading] = useState(true);
  const [error, setError] = useState<string | null>(null);

  useEffect(() => {
    let cancelled = false;
    (async () => {
      try {
        const res = await fetch(`https://api.github.com/repos/${WORKFLOW}/runs?per_page=5`);
        const json = await res.json();
        if (cancelled) return;
        if (!res.ok) {
          setError(`GitHub did not send the runs (${res.status})`);
          return;
        }
        setRuns(json.workflow_runs ?? []);
      } catch (err) {
        if (!cancelled) setError(err instanceof Error ? err.message : "Failed");
      } finally {
        if (!cancelled) setLoading(false);
      }
    })();
    return () => {
      cancelled = true;
    };
  }, []);

  return (
    <section className="rounded-xl border border-neutral-800 bg-neutral-900/50 p-4">
      <h2 className="text-lg font-semibold">Automatic publishing</h2>
      <p className="mt-1 text-sm text-neutral-400">
        GitHub prepares and publishes the social posts twice a day.{" "}
        <a
          href={`https://github.com/${WORKFLOW}`}
          target="_blank"
          rel="noreferrer"
          className="text-cyan-300 hover:underline"
        >
          Run it now on GitHub
        </a>
      </p>
      {error ? <p className="mt-2 text-sm text-red-300">{error}</p> : null}
      {runs.length === 0 && !loading && !error ? (
        <p className="mt-2 text-sm text-neutral-500">No runs yet.</p>
      ) : null}
      <ul className="mt-3 space-y-2">
        {runs.map((run) => (
          <li key={run.id} className="flex flex-wrap items-center justify-between gap-2 text-sm">
            <div>
              <a href={run.html_url} target="_blank" rel="noreferrer" className="text-cyan-300 hover:underline">
                {EVENT_LABELS[run.event] ?? run.event}
              </a>
              <p className="text-xs text-neutral-500">{new Date(run.created_at).toLocaleString()}</p>
            </div>
            <span
              className={`rounded px-2 py-0.5 text-xs font-semibold ${
                run.conclusion === "success"
                  ? "bg-emerald-500/20 text-emerald-200"
                  : run.conclusion === "failure"
                    ? "bg-red-500/20 text-red-200"
                    : "bg-neutral-800 text-neutral-300"
              }`}
            >
              {run.conclusion ?? run.status}
            </span>
          </li>
        ))}
      </ul>
    </section>
  );
}
