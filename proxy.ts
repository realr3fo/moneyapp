import { NextResponse, type NextRequest } from "next/server";
import { accessCookie, validAccess } from "./lib/access";

export function proxy(request: NextRequest) {
  const pin = process.env.ACCESS_PIN;
  const path = request.nextUrl.pathname;
  const unlockRequest = path === "/unlock" && request.method === "GET"
    || path === "/unlock/session" && request.method === "POST";
  if (pin && !unlockRequest &&
    !validAccess(request.cookies.get(accessCookie)?.value, pin)) {
    if ((request.method !== "GET" && request.method !== "HEAD") || path.startsWith("/api/")) {
      return new NextResponse("Unlock moneyapp first.", { status: 401 });
    }
    return NextResponse.redirect(new URL("/unlock", request.url));
  }
  const response = NextResponse.next();
  response.headers.set("Cache-Control", "private, no-store");
  return response;
}

export const config = {
  matcher: ["/((?!_next/|favicon.ico|icons/|fonts/|apple-touch-icon.png|manifest.webmanifest|sw.js|offline.html).*)"],
};
