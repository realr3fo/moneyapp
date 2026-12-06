import { NextResponse, type NextRequest } from "next/server";
import { accessCookie, accessDuration, accessToken, sameSecret } from "../../../lib/access";

export async function POST(request: NextRequest) {
  const pin = process.env.ACCESS_PIN;
  const form = await request.formData();
  const supplied = form.get("pin");
  if (pin && (typeof supplied !== "string" || !sameSecret(supplied, pin))) {
    return new NextResponse(null, { status: 303, headers: { Location: "/unlock?invalid=1" } });
  }
  const response = new NextResponse(null, { status: 303, headers: { Location: "/" } });
  if (pin) response.cookies.set(accessCookie, accessToken(pin), {
    path: "/",
    httpOnly: true,
    secure: request.nextUrl.protocol === "https:" || process.env.VERCEL === "1",
    sameSite: "lax",
    maxAge: accessDuration,
  });
  return response;
}
