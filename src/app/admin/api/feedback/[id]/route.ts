import { isAdminOrAgentRequest } from "@/lib/admin-auth";
import { getFeedbackReport, updateFeedbackStatus } from "@/lib/feedback-reports";
import { FEEDBACK_STATUSES, type FeedbackStatus } from "@/lib/feedback-schema";

export const runtime = "nodejs";
export const dynamic = "force-dynamic";

export async function GET(
  request: Request,
  context: { params: Promise<{ id: string }> },
) {
  if (!(await isAdminOrAgentRequest(request))) {
    return Response.json({ error: "unauthorized" }, { status: 401 });
  }
  const { id } = await context.params;
  const item = await getFeedbackReport(id);
  if (!item) return Response.json({ error: "not found" }, { status: 404 });
  return Response.json(item, { headers: { "Cache-Control": "no-store" } });
}

export async function PATCH(
  request: Request,
  context: { params: Promise<{ id: string }> },
) {
  if (!(await isAdminOrAgentRequest(request))) {
    return Response.json({ error: "unauthorized" }, { status: 401 });
  }
  const { id } = await context.params;
  let body: unknown;
  try {
    body = await request.json();
  } catch {
    return Response.json({ error: "invalid JSON" }, { status: 400 });
  }
  const obj = typeof body === "object" && body !== null ? (body as Record<string, unknown>) : {};
  const statusRaw = String(obj.status ?? "");
  if (!(FEEDBACK_STATUSES as readonly string[]).includes(statusRaw)) {
    return Response.json({ error: "invalid status" }, { status: 400 });
  }
  const note = typeof obj.triage_note === "string" ? obj.triage_note : undefined;
  const updated = await updateFeedbackStatus(id, statusRaw as FeedbackStatus, note);
  if (!updated) return Response.json({ error: "not found" }, { status: 404 });
  return Response.json(updated, { headers: { "Cache-Control": "no-store" } });
}
