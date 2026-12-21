import { NextResponse } from "next/server";
import {
  ADMIN_COOKIE_NAME,
  computeAdminSessionToken,
  verifyAdminPassword,
} from "@/lib/admin-auth";

export async function POST(request: Request) {
  const formData = await request.formData();
  const password = String(formData.get("password") ?? "");
  const origin = new URL(request.url).origin;

  if (!verifyAdminPassword(password)) {
    return NextResponse.redirect(`${origin}/admin?error=invalid-password`);
  }

  const token = await computeAdminSessionToken();
  if (!token) {
    return NextResponse.redirect(`${origin}/admin?error=admin-unconfigured`);
  }

  const response = NextResponse.redirect(`${origin}/admin`);
  response.cookies.set({
    name: ADMIN_COOKIE_NAME,
    value: token,
    httpOnly: true,
    sameSite: "lax",
    secure: process.env.NODE_ENV === "production",
    path: "/",
    maxAge: 60 * 60 * 12,
  });

  return response;
}
