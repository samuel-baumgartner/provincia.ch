import { NextResponse } from "next/server";
import { readMarketingState } from "@/lib/marketing-state";

export const dynamic = "force-dynamic";

/** Read by the marketing scripts. Holds nothing secret: the same data is in the public repo. */
export async function GET() {
  try {
    return NextResponse.json(await readMarketingState());
  } catch {
    return NextResponse.json({ error: "Unavailable" }, { status: 503 });
  }
}
