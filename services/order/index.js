import { createPool, withTx } from "../lib/db.js";
import { createServer, fetchJson, listen, pathOf, readJson, send } from "../lib/http.js";
import { bearer, verifyToken } from "../lib/auth.js";
import { internalToken, intEnv, required } from "../lib/env.js";

const pool = createPool(required("ORDER_DATABASE_URL", "postgres://yunting:yunting_dev@127.0.0.1:5432/yunting_orders"));
const port = intEnv("PORT", 8715);
const cartUrl = required("CART_URL", "http://127.0.0.1:8713");
const inventoryUrl = required("INVENTORY_URL", "http://127.0.0.1:8714");
const paymentUrl = required("PAYMENT_URL", "http://127.0.0.1:8716");

async function migrate() {
  await pool.query(`
    CREATE TABLE IF NOT EXISTS orders (
      id TEXT PRIMARY KEY,
      user_id TEXT NOT NULL,
      status TEXT NOT NULL,
      total_cents INTEGER NOT NULL,
      address TEXT NOT NULL,
      idempotency_key TEXT NOT NULL,
      created_at TIMESTAMPTZ NOT NULL DEFAULT now(),
      UNIQUE (user_id, idempotency_key)
    )
  `);
  await pool.query(`
    CREATE TABLE IF NOT EXISTS order_items (
      order_id TEXT NOT NULL REFERENCES orders(id),
      sku TEXT NOT NULL,
      name TEXT NOT NULL,
      price_cents INTEGER NOT NULL,
      quantity INTEGER NOT NULL,
      PRIMARY KEY (order_id, sku)
    )
  `);
  await pool.query(`CREATE INDEX IF NOT EXISTS orders_user_idx ON orders (user_id, created_at DESC)`);
}

function requireUser(req) {
  const payload = verifyToken(bearer(req));
  if (!payload?.sub) {
    const error = new Error("请先登录");
    error.status = 401;
    throw error;
  }
  return payload;
}

function internalHeaders() {
  return { "x-internal-token": internalToken() };
}

async function loadOrder(orderId, userId) {
  const order = await pool.query(
    `SELECT id, user_id, status, total_cents, address, created_at
     FROM orders WHERE id = $1 AND user_id = $2`,
    [orderId, userId],
  );
  if (!order.rows[0]) return null;
  const items = await pool.query(
    `SELECT sku, name, price_cents, quantity FROM order_items WHERE order_id = $1 ORDER BY sku`,
    [orderId],
  );
  const row = order.rows[0];
  return {
    id: row.id,
    status: row.status,
    totalCents: row.total_cents,
    address: row.address,
    createdAt: row.created_at,
    items: items.rows.map((item) => ({
      sku: item.sku,
      name: item.name,
      priceCents: item.price_cents,
      quantity: item.quantity,
    })),
  };
}

async function placeOrder(user, address, idempotencyKey, authorization) {
  const existing = await pool.query(
    `SELECT id FROM orders WHERE user_id = $1 AND idempotency_key = $2`,
    [user.sub, idempotencyKey],
  );
  if (existing.rows[0]) {
    return loadOrder(existing.rows[0].id, user.sub);
  }

  const cart = await fetchJson(`${cartUrl}/cart`, {
    headers: { authorization },
  });
  if (!cart.items?.length) {
    const error = new Error("购物车是空的");
    error.status = 400;
    throw error;
  }

  const orderId = `ord_${crypto.randomUUID()}`;
  try {
    await withTx(pool, async (client) => {
      await client.query(
        `INSERT INTO orders (id, user_id, status, total_cents, address, idempotency_key)
         VALUES ($1, $2, 'pending', $3, $4, $5)`,
        [orderId, user.sub, cart.totalCents, address, idempotencyKey],
      );
      for (const item of cart.items) {
        await client.query(
          `INSERT INTO order_items (order_id, sku, name, price_cents, quantity)
           VALUES ($1, $2, $3, $4, $5)`,
          [orderId, item.sku, item.name, item.priceCents, item.quantity],
        );
      }
    });
  } catch (error) {
    if (error.code === "23505") {
      const again = await pool.query(
        `SELECT id FROM orders WHERE user_id = $1 AND idempotency_key = $2`,
        [user.sub, idempotencyKey],
      );
      return loadOrder(again.rows[0].id, user.sub);
    }
    throw error;
  }

  try {
    await fetchJson(`${inventoryUrl}/reserve`, {
      method: "POST",
      headers: internalHeaders(),
      body: JSON.stringify({
        orderId,
        items: cart.items.map((item) => ({ sku: item.sku, quantity: item.quantity })),
      }),
    });
    await fetchJson(`${paymentUrl}/charge`, {
      method: "POST",
      headers: internalHeaders(),
      body: JSON.stringify({ orderId, userId: user.sub, amountCents: cart.totalCents }),
    });
    await fetchJson(`${inventoryUrl}/commit`, {
      method: "POST",
      headers: internalHeaders(),
      body: JSON.stringify({ orderId }),
    });
    await pool.query(`UPDATE orders SET status = 'paid' WHERE id = $1`, [orderId]);
    await fetchJson(`${cartUrl}/cart`, {
      method: "DELETE",
      headers: { authorization },
    });
  } catch (error) {
    await fetchJson(`${inventoryUrl}/release`, {
      method: "POST",
      headers: internalHeaders(),
      body: JSON.stringify({ orderId }),
    }).catch(() => undefined);
    await pool.query(`UPDATE orders SET status = 'cancelled' WHERE id = $1 AND status = 'pending'`, [orderId]);
    throw error;
  }

  return loadOrder(orderId, user.sub);
}

const server = createServer(async (req, res) => {
  const url = pathOf(req);

  if (req.method === "GET" && url.pathname === "/health") {
    await pool.query("SELECT 1");
    send(res, 200, { ok: true, service: "order" });
    return;
  }

  const user = requireUser(req);
  const authorization = req.headers.authorization || "";

  if (req.method === "POST" && url.pathname === "/orders") {
    const body = await readJson(req);
    const address = String(body.address || "").trim();
    const idempotencyKey = String(req.headers["idempotency-key"] || body.idempotencyKey || "").trim();
    if (address.length < 6 || address.length > 120) {
      send(res, 400, { error: "请填写完整收货地址" });
      return;
    }
    if (!/^[A-Za-z0-9_-]{8,80}$/.test(idempotencyKey)) {
      send(res, 400, { error: "缺少下单幂等键" });
      return;
    }
    const order = await placeOrder(user, address, idempotencyKey, authorization);
    send(res, 201, { order });
    return;
  }

  if (req.method === "GET" && url.pathname === "/orders") {
    const found = await pool.query(
      `SELECT id, status, total_cents, address, created_at
       FROM orders WHERE user_id = $1 ORDER BY created_at DESC LIMIT 30`,
      [user.sub],
    );
    send(res, 200, {
      items: found.rows.map((row) => ({
        id: row.id,
        status: row.status,
        totalCents: row.total_cents,
        address: row.address,
        createdAt: row.created_at,
      })),
    });
    return;
  }

  const detail = url.pathname.match(/^\/orders\/(ord_[A-Za-z0-9-]+)$/);
  if (req.method === "GET" && detail) {
    const order = await loadOrder(detail[1], user.sub);
    if (!order) {
      send(res, 404, { error: "订单不存在" });
      return;
    }
    send(res, 200, { order });
    return;
  }

  send(res, 404, { error: "not_found" });
});

await migrate();
listen(server, port, "order-service");
