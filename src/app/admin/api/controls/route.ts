import { NextResponse } from "next/server";
import { isAdminAuthed } from "@/lib/admin-auth";
import {
  getMarketingControls,
  saveMarketingControls,
  type MarketingControls,
} from "@/lib/marketing-controls";
import {
  clearRedditHalt,
  getPublishLedger,
  summarizePublishLedger,
} from "@/lib/publish-ledger";

export async function GET() {
  if (!(await isAdminAuthed())) {
    return NextResponse.json({ error: "Unauthorized" }, { status: 401 });
  }
  const [controls, ledger] = await Promise.all([getMarketingControls(), getPublishLedger()]);
  return NextResponse.json({
    controls,
    ledgerSummary: summarizePublishLedger(ledger),
  });
}

export async function POST(req: Request) {
  if (!(await isAdminAuthed())) {
    return NextResponse.json({ error: "Unauthorized" }, { status: 401 });
  }

  const body = (await req.json().catch(() => ({}))) as {
    controls?: Partial<MarketingControls>;
    clearHalt?: boolean;
  };

  try {
    if (body.clearHalt) await clearRedditHalt();
    const controls = body.controls
      ? await saveMarketingControls(body.controls, "admin")
      : await getMarketingControls();
    const ledger = await getPublishLedger();
    return NextResponse.json({
      ok: true,
      controls,
      ledgerSummary: summarizePublishLedger(ledger),
    });
  } catch (err) {
    const error = `Not saved: ${err instanceof Error ? err.message : String(err)}`;
    return NextResponse.json({ error }, { status: 500 });
  }
}
