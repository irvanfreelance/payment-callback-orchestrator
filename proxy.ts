import { NextResponse } from "next/server";
import type { NextRequest } from "next/server";
import { readSessionFromToken, SESSION_COOKIE } from "@/lib/security/session";

export function proxy(request: NextRequest) {
  const { pathname } = request.nextUrl;
  const session = readSessionFromToken(request.cookies.get(SESSION_COOKIE)?.value);
  const isAdminPage = pathname.startsWith("/admin");
  const isLogin = pathname === "/login";

  if (isAdminPage && !session) {
    const url = request.nextUrl.clone();
    url.pathname = "/login";
    url.searchParams.set("next", pathname);
    return NextResponse.redirect(url);
  }
  if (isLogin && session) {
    return NextResponse.redirect(new URL("/admin", request.url));
  }
  return NextResponse.next();
}

export const config = {
  matcher: ["/admin/:path*", "/login"],
};
