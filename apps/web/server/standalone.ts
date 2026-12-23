import { cookies } from "next/headers";
import { NextRequest, NextResponse } from "next/server";
import { hashPassword, signToken, verifyPassword, verifyToken } from "./auth";
import { products } from "./catalog";
import { sql } from "./db";

type UserRow = { id: string; username: string; display_name: string; password_hash: string };
type ProductRow = {
  sku: string;
  category: string;
  name: string;
  summary: string;
  price_cents: number;
  available: number;
};

async function ensureSeed() {
  const store = globalThis as unknown as { ytSeeded?: Promise<void> };
  store.ytSeeded ??= (async () => {
    for (const product of products) {
      await sql(
        `INSERT INTO products (sku, category, name, summary, price_cents, available)
         VALUES ($1, $2, $3, $4, $5, 80)
         ON CONFLICT (sku) DO NOTHING`,
        [product.sku, product.category, product.name, product.summary, product.priceCents],
      );
    }
    const demo = await sql<UserRow>("SELECT id FROM users WHERE username = $1", ["linxia"]);
    if (demo.length === 0) {
      await sql(
        `INSERT INTO users (id, username, display_name, password_hash) VALUES ($1, $2, $3, $4)`,
        ["usr_demo_linxia", "linxia", "林夏", hashPassword(process.env.DEMO_PASSWORD || "Yunting#2026")],
      );
    }
  })().catch((error) => {
    store.ytSeeded = undefined;
    throw error;
  });
  await store.ytSeeded;
}

function mapProduct(row: ProductRow) {
  return {
    sku: row.sku,
    category: row.category,
    name: row.name,
    summary: row.summary,
    priceCents: row.price_cents,
    available: row.available,
  };
}

async function currentUser() {
  const jar = await cookies();
  const payload = verifyToken(jar.get("yt_session")?.value);
  if (!payload) return null;
  const rows = await sql<UserRow>(
    "SELECT id, username, display_name, password_hash FROM users WHERE id = $1",
    [payload.sub],
  );
  return rows[0] ?? null;
}

async function readBody(request: NextRequest) {
  const text = await request.text();
  if (!text) return {};
  return JSON.parse(text) as Record<string, unknown>;
}

async function cartOf(userId: string) {
  const rows = await sql<ProductRow & { quantity: number }>(
    `SELECT p.sku, p.category, p.name, p.summary, p.price_cents, p.available, c.quantity
     FROM cart_items c JOIN products p ON p.sku = c.sku
     WHERE c.user_id = $1`,
    [userId],
  );
  const items = rows.map((row) => ({ ...mapProduct(row), quantity: row.quantity }));
  return {
    items,
    totalCents: items.reduce((sum, item) => sum + item.priceCents * item.quantity, 0),
  };
}

export async function handleStandalone(request: NextRequest, path: string[]) {
  await ensureSeed();
  const joined = path.join("/");
  const url = new URL(request.url);

  if (request.method === "GET" && joined === "catalog") {
    const q = (url.searchParams.get("q") || "").trim();
    const category = (url.searchParams.get("category") || "").trim();
    const rows = await sql<ProductRow>(
      `SELECT sku, category, name, summary, price_cents, available
       FROM products
       WHERE ($1 = '' OR category = $1)
         AND ($2 = '' OR name ILIKE '%' || $2 || '%' OR summary ILIKE '%' || $2 || '%')
       ORDER BY sku`,
      [category, q],
    );
    return NextResponse.json({ items: rows.map(mapProduct) });
  }

  if (request.method === "GET" && path[0] === "products" && path[1]) {
    const rows = await sql<ProductRow>(
      `SELECT sku, category, name, summary, price_cents, available FROM products WHERE sku = $1`,
      [path[1]],
    );
    if (!rows[0]) return NextResponse.json({ error: "商品不存在" }, { status: 404 });
    return NextResponse.json({ product: mapProduct(rows[0]) });
  }

  if (request.method === "GET" && joined === "stock") {
    const sku = url.searchParams.get("skus") || "";
    const rows = await sql<{ sku: string; available: number }>(
      `SELECT sku, available FROM products WHERE sku = $1`,
      [sku],
    );
    return NextResponse.json({ items: rows });
  }

  if (request.method === "POST" && (joined === "auth/login" || joined === "auth/register")) {
    const body = await readBody(request);
    const username = String(body.username || "").trim().toLowerCase();
    const password = String(body.password || "");
    if (joined === "auth/register") {
      const displayName = String(body.displayName || username).trim().slice(0, 32) || username;
      if (!/^[a-z0-9_]{3,24}$/.test(username) || password.length < 8) {
        return NextResponse.json({ error: "用户名或密码不符合要求" }, { status: 400 });
      }
      const id = `usr_${crypto.randomUUID()}`;
      try {
        await sql(
          `INSERT INTO users (id, username, display_name, password_hash) VALUES ($1, $2, $3, $4)`,
          [id, username, displayName, hashPassword(password)],
        );
      } catch {
        return NextResponse.json({ error: "这个用户名已经被使用" }, { status: 409 });
      }
      const response = NextResponse.json({ user: { id, username, displayName } }, { status: 201 });
      response.cookies.set("yt_session", signToken({ sub: id, username }), {
        httpOnly: true,
        sameSite: "lax",
        path: "/",
      });
      return response;
    }
    const rows = await sql<UserRow>(
      "SELECT id, username, display_name, password_hash FROM users WHERE username = $1",
      [username],
    );
    const user = rows[0];
    if (!user || !verifyPassword(password, user.password_hash)) {
      return NextResponse.json({ error: "用户名或密码不正确" }, { status: 401 });
    }
    const response = NextResponse.json({
      user: { id: user.id, username: user.username, displayName: user.display_name },
    });
    response.cookies.set("yt_session", signToken({ sub: user.id, username: user.username }), {
      httpOnly: true,
      sameSite: "lax",
      path: "/",
    });
    return response;
  }

  if (request.method === "GET" && joined === "auth/me") {
    const user = await currentUser();
    if (!user) return NextResponse.json({ error: "请先登录" }, { status: 401 });
    return NextResponse.json({
      user: { id: user.id, username: user.username, displayName: user.display_name },
    });
  }

  const user = await currentUser();
  if (!user) return NextResponse.json({ error: "请先登录" }, { status: 401 });

  if (request.method === "GET" && joined === "cart") {
    return NextResponse.json(await cartOf(user.id));
  }

  if (request.method === "POST" && joined === "cart/items") {
    const body = await readBody(request);
    const sku = String(body.sku || "");
    const quantity = Number(body.quantity || 1);
    if (!Number.isInteger(quantity) || quantity < 1 || quantity > 10) {
      return NextResponse.json({ error: "数量不正确" }, { status: 400 });
    }
    const found = await sql("SELECT sku FROM products WHERE sku = $1", [sku]);
    if (!found[0]) return NextResponse.json({ error: "商品不存在" }, { status: 404 });
    await sql(
      `INSERT INTO cart_items (user_id, sku, quantity) VALUES ($1, $2, $3)
       ON CONFLICT (user_id, sku) DO UPDATE SET quantity = LEAST(10, cart_items.quantity + EXCLUDED.quantity)`,
      [user.id, sku, quantity],
    );
    return NextResponse.json(await cartOf(user.id));
  }

  if (path[0] === "cart" && path[1] === "items" && path[2] && request.method === "PATCH") {
    const body = await readBody(request);
    const quantity = Number(body.quantity);
    if (!Number.isInteger(quantity) || quantity < 0 || quantity > 10) {
      return NextResponse.json({ error: "数量不正确" }, { status: 400 });
    }
    if (quantity === 0) {
      await sql(`DELETE FROM cart_items WHERE user_id = $1 AND sku = $2`, [user.id, path[2]]);
    } else {
      await sql(`UPDATE cart_items SET quantity = $3 WHERE user_id = $1 AND sku = $2`, [
        user.id,
        path[2],
        quantity,
      ]);
    }
    return NextResponse.json(await cartOf(user.id));
  }

  if (request.method === "POST" && joined === "orders") {
    const body = await readBody(request);
    const address = String(body.address || "").trim();
    const idempotencyKey = String(request.headers.get("idempotency-key") || body.idempotencyKey || "");
    if (address.length < 6) return NextResponse.json({ error: "请填写完整收货地址" }, { status: 400 });
    if (!/^[A-Za-z0-9_-]{8,80}$/.test(idempotencyKey)) {
      return NextResponse.json({ error: "缺少下单幂等键" }, { status: 400 });
    }
    const existing = await sql<{ id: string }>(
      `SELECT id FROM orders WHERE user_id = $1 AND idempotency_key = $2`,
      [user.id, idempotencyKey],
    );
    if (existing[0]) {
      return orderResponse(existing[0].id, user.id, 200);
    }
    const cart = await cartOf(user.id);
    if (cart.items.length === 0) return NextResponse.json({ error: "购物车是空的" }, { status: 400 });
    for (const item of cart.items) {
      const updated = await sql<{ sku: string }>(
        `UPDATE products SET available = available - $2 WHERE sku = $1 AND available >= $2 RETURNING sku`,
        [item.sku, item.quantity],
      );
      if (!updated[0]) {
        return NextResponse.json({ error: `库存不足: ${item.sku}` }, { status: 409 });
      }
    }
    const orderId = `ord_${crypto.randomUUID()}`;
    await sql(
      `INSERT INTO orders (id, user_id, status, total_cents, address, idempotency_key)
       VALUES ($1, $2, 'paid', $3, $4, $5)`,
      [orderId, user.id, cart.totalCents, address, idempotencyKey],
    );
    for (const item of cart.items) {
      await sql(
        `INSERT INTO order_items (order_id, sku, name, price_cents, quantity) VALUES ($1, $2, $3, $4, $5)`,
        [orderId, item.sku, item.name, item.priceCents, item.quantity],
      );
    }
    await sql(`DELETE FROM cart_items WHERE user_id = $1`, [user.id]);
    return orderResponse(orderId, user.id, 201);
  }

  if (request.method === "GET" && joined === "orders") {
    const rows = await sql<{
      id: string;
      status: string;
      total_cents: number;
      address: string;
      created_at: string;
    }>(
      `SELECT id, status, total_cents, address, created_at FROM orders WHERE user_id = $1 ORDER BY created_at DESC LIMIT 30`,
      [user.id],
    );
    return NextResponse.json({
      items: rows.map((row) => ({
        id: row.id,
        status: row.status,
        totalCents: row.total_cents,
        address: row.address,
        createdAt: row.created_at,
      })),
    });
  }

  if (request.method === "GET" && path[0] === "orders" && path[1]) {
    return orderResponse(path[1], user.id, 200);
  }

  return NextResponse.json({ error: "not_found" }, { status: 404 });
}

async function orderResponse(orderId: string, userId: string, status: number) {
  const orders = await sql<{
    id: string;
    status: string;
    total_cents: number;
    address: string;
    created_at: string;
  }>(`SELECT id, status, total_cents, address, created_at FROM orders WHERE id = $1 AND user_id = $2`, [
    orderId,
    userId,
  ]);
  if (!orders[0]) return NextResponse.json({ error: "订单不存在" }, { status: 404 });
  const items = await sql<{ sku: string; name: string; price_cents: number; quantity: number }>(
    `SELECT sku, name, price_cents, quantity FROM order_items WHERE order_id = $1`,
    [orderId],
  );
  const row = orders[0];
  return NextResponse.json(
    {
      order: {
        id: row.id,
        status: row.status,
        totalCents: row.total_cents,
        address: row.address,
        createdAt: row.created_at,
        items: items.map((item) => ({
          sku: item.sku,
          name: item.name,
          priceCents: item.price_cents,
          quantity: item.quantity,
        })),
      },
    },
    { status },
  );
}
