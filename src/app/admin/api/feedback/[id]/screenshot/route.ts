import { isAdminOrAgentRequest } from "@/lib/admin-auth";
import { getFeedbackAttachment } from "@/lib/feedback-reports";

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
  const buf = await getFeedbackAttachment(id, "shot");
  if (!buf) return Response.json({ error: "not found" }, { status: 404 });
  return new Response(new Uint8Array(buf), {
    status: 200,
    headers: {
      "Content-Type": "image/jpeg",
      "Cache-Control": "private, max-age=3600",
    },
  });
}
