"use server";

import { revalidatePath } from "next/cache";
import { isAdminAuthed } from "@/lib/admin-auth";
import { setInstallLabel } from "@/lib/perf-reports";

export async function markInstall(formData: FormData) {
  if (!(await isAdminAuthed())) throw new Error("Unauthorized");
  const id = String(formData.get("install") ?? "");
  const label = formData.get("label");
  if (!/^[0-9a-f-]{36}$/i.test(id) || (label !== "team" && label !== "player")) throw new Error("Bad request");
  await setInstallLabel(id, label);
  revalidatePath("/admin/players");
}
