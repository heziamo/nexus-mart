import { createServer, listen, pathOf, send } from "../lib/http.js";
import { redis } from "../lib/redis.js";
import { intEnv, required } from "../lib/env.js";

const port = intEnv("PORT", 8787);
const cache = redis();

const routes = [
  { prefix: "/api/auth", target: required("USER_URL", "http://127.0.0.1:8711"), strip: "/api/auth", rewrite: "" },
  { prefix: "/api/products", target: required("PRODUCT_URL", "http://127.0.0.1:8712"), strip: "/api", rewrite: "" },
  { prefix: "/api/categories", target: required("PRODUCT_URL", "http://127.0.0.1:8712"), strip: "/api", rewrite: "" },
  { prefix: "/api/cart", target: required("CART_URL", "http://127.0.0.1:8713"), strip: "/api", rewrite: "" },
  { prefix: "/api/orders", target: required("ORDER_URL", "http://127.0.0.1:8715"), strip: "/api", rewrite: "" },
  { prefix: "/api/stock", target: required("INVENTORY_URL", "http://127.0.0.1:8714"), strip: "/api", rewrite: "" },
];

const metrics = {
  requests: 0,
  errors: 0,
  limited: 0,
};

function matchRoute(pathname) {
  return routes.find((route) => pathname === route.prefix || pathname.startsWith(`${route.prefix}/`));
}

async function rateLimit(ip) {
  const key = `rl:${ip}:${Math.floor(Date.now() / 1000)}`;
  try {
    const count = await cache.incr(key);
    if (count === 1) await cache.expire(key, 2);
    return count <= Number(process.env.RATE_LIMIT_PER_SEC || 20000);
  } catch {
    return true;
  }
}

async function touchPresence(req) {
  const sid = req.headers["x-session-id"];
  if (!sid || typeof sid !== "string" || sid.length > 80) return;
  try {
    await cache.set(`presence:${sid}`, "1", "EX", 45);
  } catch {
    // Presence is observational and must not fail checkout or browsing.
  }
}

async function onlineCount() {
  try {
    let cursor = "0";
    let total = 0;
    do {
      const [next, keys] = await cache.scan(cursor, "MATCH", "presence:*", "COUNT", 200);
      cursor = next;
      total += keys.length;
    } while (cursor !== "0");
    return total;
  } catch {
    return 0;
  }
}

async function proxy(req, res, route, url) {
  const upstreamPath = `${route.rewrite}${url.pathname.slice(route.strip.length) || ""}${url.search}`;
  const target = `${route.target}${upstreamPath === "" ? "/" : upstreamPath}`;
  const headers = {};
  for (const name of ["authorization", "content-type", "idempotency-key", "x-request-id"]) {
    if (req.headers[name]) headers[name] = req.headers[name];
  }
  const init = { method: req.method, headers };
  if (req.method !== "GET" && req.method !== "HEAD") {
    const chunks = [];
    for await (const chunk of req) chunks.push(chunk);
    init.body = Buffer.concat(chunks);
  }
  const upstream = await fetch(target, init);
  const text = await upstream.text();
  res.writeHead(upstream.status, {
    "content-type": upstream.headers.get("content-type") || "application/json; charset=utf-8",
    "cache-control": "no-store",
  });
  res.end(text);
}

const server = createServer(async (req, res) => {
  metrics.requests += 1;
  const url = pathOf(req);
  const ip = req.socket.remoteAddress || "unknown";

  if (req.method === "GET" && url.pathname === "/health") {
    send(res, 200, { ok: true, service: "gateway" });
    return;
  }

  if (req.method === "GET" && url.pathname === "/metrics") {
    send(res, 200, { ...metrics, online: await onlineCount() });
    return;
  }

  if (req.method === "POST" && url.pathname === "/api/presence") {
    await touchPresence(req);
    send(res, 200, { ok: true, online: await onlineCount() });
    return;
  }

  if (!(await rateLimit(ip))) {
    metrics.limited += 1;
    send(res, 429, { error: "请求过于频繁，请稍后再试" });
    return;
  }

  await touchPresence(req);

  if (req.method === "GET" && url.pathname === "/api/catalog") {
    const cacheKey = `catalog:${url.searchParams.get("category") || ""}:${url.searchParams.get("q") || ""}`;
    try {
      const hit = await cache.get(cacheKey);
      if (hit) {
        res.writeHead(200, { "content-type": "application/json; charset=utf-8", "x-cache": "HIT" });
        res.end(hit);
        return;
      }
    } catch {
      // Fall through to live aggregation.
    }
    const productUrl = required("PRODUCT_URL", "http://127.0.0.1:8712");
    const inventoryUrl = required("INVENTORY_URL", "http://127.0.0.1:8714");
    const query = url.searchParams.toString();
    const [productsRes, stockRes] = await Promise.all([
      fetch(`${productUrl}/products${query ? `?${query}` : ""}`),
      fetch(`${inventoryUrl}/stock`),
    ]);
    const products = await productsRes.json();
    const stock = await stockRes.json();
    const stockMap = new Map(stock.items.map((item) => [item.sku, item.available]));
    const payload = JSON.stringify({
      items: products.items.map((item) => ({ ...item, available: stockMap.get(item.sku) ?? 0 })),
    });
    try {
      await cache.set(cacheKey, payload, "EX", 2);
    } catch {
      // Cache write failure does not change the response.
    }
    res.writeHead(200, { "content-type": "application/json; charset=utf-8", "x-cache": "MISS" });
    res.end(payload);
    return;
  }

  const route = matchRoute(url.pathname);
  if (!route) {
    metrics.errors += 1;
    send(res, 404, { error: "not_found" });
    return;
  }

  try {
    await proxy(req, res, route, url);
  } catch (error) {
    metrics.errors += 1;
    console.error("proxy", error.message);
    send(res, 502, { error: "上游服务暂时不可用" });
  }
});

listen(server, port, "gateway");
