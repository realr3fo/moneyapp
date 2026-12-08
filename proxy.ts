import { NextResponse } from "next/server";

export function proxy() {
  const response = NextResponse.next();
  response.headers.set("Cache-Control", "private, no-store");
  return response;
}

export const config = {
  matcher: ["/((?!_next/|favicon.ico|icons/|fonts/|apple-touch-icon.png|manifest.webmanifest|sw.js|offline.html).*)"],
};
