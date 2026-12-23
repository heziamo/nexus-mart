import { createPool, withTx } from "../lib/db.js";
import { createServer, listen, pathOf, readJson, send } from "../lib/http.js";
import { internalToken, intEnv, required } from "../lib/env.js";
import { products } from "../catalog.js";

const pool = createPool(required("INVENTORY_DATABASE_URL", "postgres://yunting:yunting_dev@127.0.0.1:5432/yunting_inventory"));
const port = intEnv("PORT", 8714);

async function migrate() {
  await pool.query(`
    CREATE TABLE IF NOT EXISTS stock (
      sku TEXT PRIMARY KEY,
      available INTEGER NOT NULL CHECK (available >= 0),
      reserved INTEGER NOT NULL DEFAULT 0 CHECK (reserved >= 0)
    )
  `);
  await pool.query(`
    CREATE TABLE IF NOT EXISTS reservations (
      id TEXT PRIMARY KEY,
      order_id TEXT NOT NULL,
      sku TEXT NOT NULL,
      quantity INTEGER NOT NULL CHECK (quantity > 0),
      status TEXT NOT NULL,
      created_at TIMESTAMPTZ NOT NULL DEFAULT now()
    )
  `);
  await pool.query(`CREATE INDEX IF NOT EXISTS reservations_order_idx ON reservations (order_id)`);
  for (const product of products) {
    await pool.query(
      `INSERT INTO stock (sku, available, reserved) VALUES ($1, $2, 0)
       ON CONFLICT (sku) DO NOTHING`,
      [product.sku, 80],
    );
  }
}

function assertInternal(req) {
  const token = req.headers["x-internal-token"];
  if (!internalToken() || token !== internalToken()) {
    const error = new Error("forbidden");
    error.status = 403;
    throw error;
  }
}

const server = createServer(async (req, res) => {
  const url = pathOf(req);

  if (req.method === "GET" && url.pathname === "/health") {
    await pool.query("SELECT 1");
    send(res, 200, { ok: true, service: "inventory" });
    return;
  }

  if (req.method === "GET" && url.pathname === "/stock") {
    const skus = (url.searchParams.get("skus") || "").split(",").filter(Boolean).slice(0, 50);
    const found = skus.length
      ? await pool.query(`SELECT sku, available, reserved FROM stock WHERE sku = ANY($1::text[])`, [skus])
      : await pool.query(`SELECT sku, available, reserved FROM stock ORDER BY sku`);
    send(res, 200, { items: found.rows });
    return;
  }

  if (req.method === "POST" && url.pathname === "/reserve") {
    assertInternal(req);
    const body = await readJson(req);
    const orderId = String(body.orderId || "");
    const items = Array.isArray(body.items) ? body.items : [];
    if (!orderId || items.length === 0 || items.length > 20) {
      send(res, 400, { error: "invalid reservation" });
      return;
    }
    try {
      await withTx(pool, async (client) => {
        const existing = await client.query(
          `SELECT id FROM reservations WHERE order_id = $1 AND status = 'reserved' LIMIT 1`,
          [orderId],
        );
        if (existing.rowCount) return;
        for (const item of items) {
          const sku = String(item.sku || "");
          const quantity = Number(item.quantity);
          if (!sku || !Number.isInteger(quantity) || quantity < 1 || quantity > 10) {
            const error = new Error("invalid item");
            error.status = 400;
            throw error;
          }
          const updated = await client.query(
            `UPDATE stock
             SET available = available - $2, reserved = reserved + $2
             WHERE sku = $1 AND available >= $2
             RETURNING sku`,
            [sku, quantity],
          );
          if (!updated.rowCount) {
            const error = new Error(`库存不足: ${sku}`);
            error.status = 409;
            throw error;
          }
          await client.query(
            `INSERT INTO reservations (id, order_id, sku, quantity, status)
             VALUES ($1, $2, $3, $4, 'reserved')`,
            [`rsv_${crypto.randomUUID()}`, orderId, sku, quantity],
          );
        }
      });
      send(res, 200, { ok: true });
    } catch (error) {
      if (error.status) {
        send(res, error.status, { error: error.message });
        return;
      }
      throw error;
    }
    return;
  }

  if (req.method === "POST" && url.pathname === "/commit") {
    assertInternal(req);
    const body = await readJson(req);
    const orderId = String(body.orderId || "");
    await withTx(pool, async (client) => {
      const rows = await client.query(
        `SELECT id, sku, quantity FROM reservations WHERE order_id = $1 AND status = 'reserved' FOR UPDATE`,
        [orderId],
      );
      for (const row of rows.rows) {
        await client.query(
          `UPDATE stock SET reserved = reserved - $2 WHERE sku = $1 AND reserved >= $2`,
          [row.sku, row.quantity],
        );
        await client.query(`UPDATE reservations SET status = 'committed' WHERE id = $1`, [row.id]);
      }
    });
    send(res, 200, { ok: true });
    return;
  }

  if (req.method === "POST" && url.pathname === "/release") {
    assertInternal(req);
    const body = await readJson(req);
    const orderId = String(body.orderId || "");
    await withTx(pool, async (client) => {
      const rows = await client.query(
        `SELECT id, sku, quantity FROM reservations WHERE order_id = $1 AND status = 'reserved' FOR UPDATE`,
        [orderId],
      );
      for (const row of rows.rows) {
        await client.query(
          `UPDATE stock SET available = available + $2, reserved = reserved - $2
           WHERE sku = $1 AND reserved >= $2`,
          [row.sku, row.quantity],
        );
        await client.query(`UPDATE reservations SET status = 'released' WHERE id = $1`, [row.id]);
      }
    });
    send(res, 200, { ok: true });
    return;
  }

  send(res, 404, { error: "not_found" });
});

await migrate();
listen(server, port, "inventory-service");
