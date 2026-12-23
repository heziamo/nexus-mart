import { createPool, withTx } from "../lib/db.js";
import { createServer, listen, pathOf, readJson, send } from "../lib/http.js";
import { verifyToken, bearer } from "../lib/auth.js";
import { intEnv, required } from "../lib/env.js";

const pool = createPool(required("CART_DATABASE_URL", "postgres://yunting:yunting_dev@127.0.0.1:5432/yunting_carts"));
const port = intEnv("PORT", 8713);
const productUrl = required("PRODUCT_URL", "http://127.0.0.1:8712");

async function migrate() {
  await pool.query(`
    CREATE TABLE IF NOT EXISTS cart_items (
      user_id TEXT NOT NULL,
      sku TEXT NOT NULL,
      quantity INTEGER NOT NULL CHECK (quantity > 0 AND quantity <= 10),
      updated_at TIMESTAMPTZ NOT NULL DEFAULT now(),
      PRIMARY KEY (user_id, sku)
    )
  `);
}

function requireUser(req) {
  const payload = verifyToken(bearer(req));
  if (!payload?.sub) {
    const error = new Error("请先登录");
    error.status = 401;
    throw error;
  }
  return payload.sub;
}

async function loadCart(userId) {
  const found = await pool.query(
    `SELECT sku, quantity FROM cart_items WHERE user_id = $1 ORDER BY updated_at DESC`,
    [userId],
  );
  const items = [];
  for (const row of found.rows) {
    const response = await fetch(`${productUrl}/products/${row.sku}`);
    if (!response.ok) continue;
    const body = await response.json();
    items.push({
      sku: row.sku,
      quantity: row.quantity,
      name: body.product.name,
      priceCents: body.product.priceCents,
      summary: body.product.summary,
    });
  }
  const totalCents = items.reduce((sum, item) => sum + item.priceCents * item.quantity, 0);
  return { items, totalCents };
}

const server = createServer(async (req, res) => {
  const url = pathOf(req);

  if (req.method === "GET" && url.pathname === "/health") {
    await pool.query("SELECT 1");
    send(res, 200, { ok: true, service: "cart" });
    return;
  }

  const userId = requireUser(req);

  if (req.method === "GET" && url.pathname === "/cart") {
    send(res, 200, await loadCart(userId));
    return;
  }

  if (req.method === "POST" && url.pathname === "/cart/items") {
    const body = await readJson(req);
    const sku = String(body.sku || "");
    const quantity = Number(body.quantity || 1);
    if (!/^[A-Z0-9-]{3,32}$/.test(sku) || !Number.isInteger(quantity) || quantity < 1 || quantity > 10) {
      send(res, 400, { error: "商品或数量不正确" });
      return;
    }
    const product = await fetch(`${productUrl}/products/${sku}`);
    if (!product.ok) {
      send(res, 404, { error: "商品不存在" });
      return;
    }
    await pool.query(
      `INSERT INTO cart_items (user_id, sku, quantity)
       VALUES ($1, $2, $3)
       ON CONFLICT (user_id, sku)
       DO UPDATE SET quantity = LEAST(10, cart_items.quantity + EXCLUDED.quantity), updated_at = now()`,
      [userId, sku, quantity],
    );
    send(res, 200, await loadCart(userId));
    return;
  }

  const patch = url.pathname.match(/^\/cart\/items\/([A-Z0-9-]+)$/);
  if (patch && req.method === "PATCH") {
    const body = await readJson(req);
    const quantity = Number(body.quantity);
    if (!Number.isInteger(quantity) || quantity < 0 || quantity > 10) {
      send(res, 400, { error: "数量不正确" });
      return;
    }
    if (quantity === 0) {
      await pool.query(`DELETE FROM cart_items WHERE user_id = $1 AND sku = $2`, [userId, patch[1]]);
    } else {
      await pool.query(
        `UPDATE cart_items SET quantity = $3, updated_at = now() WHERE user_id = $1 AND sku = $2`,
        [userId, patch[1], quantity],
      );
    }
    send(res, 200, await loadCart(userId));
    return;
  }

  if (patch && req.method === "DELETE") {
    await pool.query(`DELETE FROM cart_items WHERE user_id = $1 AND sku = $2`, [userId, patch[1]]);
    send(res, 200, await loadCart(userId));
    return;
  }

  if (req.method === "DELETE" && url.pathname === "/cart") {
    await withTx(pool, async (client) => {
      await client.query(`DELETE FROM cart_items WHERE user_id = $1`, [userId]);
    });
    send(res, 200, { items: [], totalCents: 0 });
    return;
  }

  send(res, 404, { error: "not_found" });
});

await migrate();
listen(server, port, "cart-service");
