import { gunzipSync } from "node:zlib";
import { isAdminOrAgentRequest } from "@/lib/admin-auth";
import { getFeedbackAttachment, getFeedbackReport } from "@/lib/feedback-reports";

export const runtime = "nodejs";
export const dynamic = "force-dynamic";

const MAX_GUNZIP_BYTES = 12 * 1024 * 1024;

export async function GET(
  request: Request,
  context: { params: Promise<{ id: string }> },
) {
  if (!(await isAdminOrAgentRequest(request))) {
    return Response.json({ error: "unauthorized" }, { status: 401 });
  }
  const { id } = await context.params;
  const gz = await getFeedbackAttachment(id, "save");
  if (!gz) return Response.json({ error: "not found" }, { status: 404 });

  const report = await getFeedbackReport(id);
  const slot = (report?.save_slot || "colony").replace(/[^A-Za-z0-9_-]/g, "_");
  try {
    const raw = gunzipSync(gz, { maxOutputLength: MAX_GUNZIP_BYTES });
    return new Response(new Uint8Array(raw), {
      status: 200,
      headers: {
        "Content-Type": "application/json; charset=utf-8",
        "Content-Disposition": `attachment; filename="${id}_${slot}.save"`,
        "Cache-Control": "no-store",
      },
    });
  } catch {
    return Response.json({ error: "corrupt save archive" }, { status: 500 });
  }
}
