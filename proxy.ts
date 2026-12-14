import { NextResponse, type NextRequest } from "next/server";

// "/" is English unless the visitor chose another language before (cookie).
// No Accept-Language redirect. The pages themselves stay static.
export function proxy(req: NextRequest) {
  const { pathname } = req.nextUrl;
  if (pathname === "/en") return NextResponse.redirect(new URL("/", req.url), 308);
  const lang = req.cookies.get("lang")?.value;
  if (lang === "bn" || lang === "hi") return NextResponse.redirect(new URL(`/${lang}`, req.url));
  return NextResponse.rewrite(new URL("/en", req.url));
}

export const config = { matcher: ["/", "/en"] };
