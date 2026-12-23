import { NextRequest, NextResponse } from "next/server";

export async function POST(request: NextRequest) {
  const site = request.headers.get("sec-fetch-site");
  if (site && site !== "same-origin" && site !== "none") {
    return NextResponse.json({ error: "cross-site request blocked" }, { status: 403 });
  }
  const response = NextResponse.json({ ok: true });
  response.cookies.set("yt_session", "", { httpOnly: true, path: "/", maxAge: 0 });
  return response;
}
