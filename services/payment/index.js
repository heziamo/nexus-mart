import { createPool } from "../lib/db.js";
import { createServer, listen, pathOf, readJson, send } from "../lib/http.js";
import { internalToken, intEnv, required } from "../lib/env.js";

const pool = createPool(required("PAYMENT_DATABASE_URL", "postgres://yunting:yunting_dev@127.0.0.1:5432/yunting_payments"));
const port = intEnv("PORT", 8716);

async function migrate() {
  await pool.query(`
    CREATE TABLE IF NOT EXISTS payments (
      id TEXT PRIMARY KEY,
      order_id TEXT NOT NULL UNIQUE,
      user_id TEXT NOT NULL,
      amount_cents INTEGER NOT NULL,
      status TEXT NOT NULL,
      created_at TIMESTAMPTZ NOT NULL DEFAULT now()
    )
  `);
}

function assertInternal(req) {
  if (!internalToken() || req.headers["x-internal-token"] !== internalToken()) {
    const error = new Error("forbidden");
    error.status = 403;
    throw error;
  }
}

const server = createServer(async (req, res) => {
  const url = pathOf(req);

  if (req.method === "GET" && url.pathname === "/health") {
    await pool.query("SELECT 1");
    send(res, 200, { ok: true, service: "payment" });
    return;
  }

  if (req.method === "POST" && url.pathname === "/charge") {
    assertInternal(req);
    const body = await readJson(req);
    const orderId = String(body.orderId || "");
    const userId = String(body.userId || "");
    const amountCents = Number(body.amountCents);
    if (!orderId || !userId || !Number.isInteger(amountCents) || amountCents <= 0) {
      send(res, 400, { error: "invalid charge" });
      return;
    }
    const existing = await pool.query(`SELECT id, status FROM payments WHERE order_id = $1`, [orderId]);
    if (existing.rows[0]) {
      send(res, 200, { paymentId: existing.rows[0].id, status: existing.rows[0].status });
      return;
    }
    // Demo channel: amounts that end with 13 fen are declined so tests can exercise compensation.
    const declined = amountCents % 100 === 13;
    const id = `pay_${crypto.randomUUID()}`;
    const status = declined ? "declined" : "captured";
    await pool.query(
      `INSERT INTO payments (id, order_id, user_id, amount_cents, status)
       VALUES ($1, $2, $3, $4, $5)`,
      [id, orderId, userId, amountCents, status],
    );
    if (declined) {
      send(res, 402, { error: "支付未完成", paymentId: id, status });
      return;
    }
    send(res, 200, { paymentId: id, status });
    return;
  }

  send(res, 404, { error: "not_found" });
});

await migrate();
listen(server, port, "payment-service");
