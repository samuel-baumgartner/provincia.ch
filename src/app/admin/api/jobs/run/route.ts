import { spawn } from "node:child_process";
import path from "node:path";
import { NextResponse } from "next/server";
import { isAdminAuthed } from "@/lib/admin-auth";

function canRunLocalJobs(): boolean {
  return (
    process.env.MARKETING_RUNNER === "enabled" || process.env.NODE_ENV === "development"
  );
}

function runPnpm(script: string): Promise<{ code: number; stdout: string; stderr: string }> {
  return new Promise((resolve) => {
    const child = spawn("pnpm", ["run", script], {
      cwd: process.cwd(),
      env: process.env,
      stdio: ["ignore", "pipe", "pipe"],
    });
    let stdout = "";
    let stderr = "";
    child.stdout?.on("data", (c: Buffer) => {
      stdout += c.toString();
    });
    child.stderr?.on("data", (c: Buffer) => {
      stderr += c.toString();
    });
    child.on("close", (code) => {
      resolve({ code: code ?? 1, stdout, stderr });
    });
  });
}

const LOCAL_SCRIPTS: Record<string, string> = {
  scan: "reddit:scan",
  engage: "reddit:engage",
  distribute: "devtalk:distribute",
  publish: "social:publish",
};

export async function POST(req: Request) {
  if (!(await isAdminAuthed())) {
    return NextResponse.json({ error: "Unauthorized" }, { status: 401 });
  }

  const body = (await req.json().catch(() => ({}))) as {
    job?: string;
  };
  const job = body.job ?? "";

  if (!canRunLocalJobs()) {
    return NextResponse.json(
      {
        error:
          "Local jobs only with MARKETING_RUNNER=enabled or NODE_ENV=development. Run pnpm on your machine.",
      },
      { status: 503 },
    );
  }

  const script = LOCAL_SCRIPTS[job];
  if (!script) {
    return NextResponse.json({ error: `Unknown job: ${job}` }, { status: 400 });
  }

  // Engage needs browser — fail clearly if asked without expecting long run
  if (job === "engage") {
    const { code, stdout, stderr } = await runPnpm(script);
    if (code !== 0) {
      return NextResponse.json(
        { error: stderr.trim() || stdout.trim() || "Engage failed", code },
        { status: 500 },
      );
    }
    return NextResponse.json({ ok: true, via: "local", job, output: stdout.slice(-2000) });
  }

  const { code, stdout, stderr } = await runPnpm(script);
  if (code !== 0) {
    return NextResponse.json(
      { error: stderr.trim() || stdout.trim() || `${script} failed`, code },
      { status: 500 },
    );
  }
  return NextResponse.json({ ok: true, via: "local", job, output: stdout.slice(-2000) });
}

export async function GET() {
  if (!(await isAdminAuthed())) {
    return NextResponse.json({ error: "Unauthorized" }, { status: 401 });
  }
  return NextResponse.json({
    localJobs: Object.keys(LOCAL_SCRIPTS),
    canRunLocal: canRunLocalJobs(),
    scriptsDir: path.resolve(process.cwd(), "scripts"),
  });
}
