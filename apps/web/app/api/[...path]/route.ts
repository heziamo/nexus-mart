import { cookies } from "next/headers";
import { NextRequest, NextResponse } from "next/server";

const COOKIE = "yt_session";

function gatewayBase() {
  return process.env.GATEWAY_URL?.replace(/\/$/, "") || "";
}

function refuseCrossSite(request: NextRequest) {
  if (request.method === "GET" || request.method === "HEAD") return null;
  const site = request.headers.get("sec-fetch-site");
  if (site && site !== "same-origin" && site !== "none") {
    return NextResponse.json({ error: "cross-site request blocked" }, { status: 403 });
  }
  return null;
}

async function proxy(request: NextRequest, path: string[]) {
  const blocked = refuseCrossSite(request);
  if (blocked) return blocked;

  const base = gatewayBase();
  if (!base) {
    const { handleStandalone } = await import("@/server/standalone");
    return handleStandalone(request, path);
  }

  const url = new URL(request.url);
  const target = `${base}/api/${path.join("/")}${url.search}`;
  const jar = await cookies();
  const token = jar.get(COOKIE)?.value;
  const headers = new Headers();
  const contentType = request.headers.get("content-type");
  if (contentType) headers.set("content-type", contentType);
  const idem = request.headers.get("idempotency-key");
  if (idem) headers.set("idempotency-key", idem);
  if (token) headers.set("authorization", `Bearer ${token}`);
  const sessionId = jar.get("yt_sid")?.value;
  if (sessionId) headers.set("x-session-id", sessionId);

  const init: RequestInit = { method: request.method, headers };
  if (request.method !== "GET" && request.method !== "HEAD") {
    init.body = await request.text();
  }

  const upstream = await fetch(target, init);
  const text = await upstream.text();
  const joined = path.join("/");
  let response: NextResponse;
  if ((joined === "auth/login" || joined === "auth/register") && upstream.ok) {
    const payload = JSON.parse(text) as { token?: string; user?: unknown };
    response = NextResponse.json({ user: payload.user }, { status: upstream.status });
    if (payload.token) {
      response.cookies.set(COOKIE, payload.token, {
        httpOnly: true,
        sameSite: "lax",
        path: "/",
        maxAge: 60 * 60 * 24 * 7,
      });
    }
  } else {
    response = new NextResponse(text, {
      status: upstream.status,
      headers: {
        "content-type": upstream.headers.get("content-type") || "application/json; charset=utf-8",
      },
    });
  }

  if (!sessionId) {
    response.cookies.set("yt_sid", crypto.randomUUID(), {
      httpOnly: true,
      sameSite: "lax",
      path: "/",
      maxAge: 60 * 60 * 24 * 30,
    });
  }

  return response;
}

export async function GET(request: NextRequest, context: { params: Promise<{ path: string[] }> }) {
  const { path } = await context.params;
  return proxy(request, path);
}

export async function POST(request: NextRequest, context: { params: Promise<{ path: string[] }> }) {
  const { path } = await context.params;
  return proxy(request, path);
}

export async function PATCH(request: NextRequest, context: { params: Promise<{ path: string[] }> }) {
  const { path } = await context.params;
  return proxy(request, path);
}

export async function DELETE(request: NextRequest, context: { params: Promise<{ path: string[] }> }) {
  const { path } = await context.params;
  return proxy(request, path);
}
