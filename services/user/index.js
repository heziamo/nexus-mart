import { createPool } from "../lib/db.js";
import { createServer, listen, pathOf, readJson, send } from "../lib/http.js";
import { hashPassword, signToken, verifyPassword, verifyToken, bearer } from "../lib/auth.js";
import { intEnv, required } from "../lib/env.js";

const pool = createPool(required("USER_DATABASE_URL", "postgres://yunting:yunting_dev@127.0.0.1:5432/yunting_users"));
const port = intEnv("PORT", 8711);

async function migrate() {
  await pool.query(`
    CREATE TABLE IF NOT EXISTS users (
      id TEXT PRIMARY KEY,
      username TEXT NOT NULL UNIQUE,
      display_name TEXT NOT NULL,
      password_hash TEXT NOT NULL,
      created_at TIMESTAMPTZ NOT NULL DEFAULT now()
    )
  `);
  const demoHash = hashPassword(process.env.DEMO_PASSWORD || "Yunting#2026");
  await pool.query(
    `INSERT INTO users (id, username, display_name, password_hash)
     VALUES ($1, $2, $3, $4)
     ON CONFLICT (username) DO NOTHING`,
    ["usr_demo_linxia", "linxia", "林夏", demoHash],
  );
}

function publicUser(row) {
  return { id: row.id, username: row.username, displayName: row.display_name };
}

const server = createServer(async (req, res) => {
  const url = pathOf(req);

  if (req.method === "GET" && url.pathname === "/health") {
    await pool.query("SELECT 1");
    send(res, 200, { ok: true, service: "user" });
    return;
  }

  if (req.method === "POST" && url.pathname === "/register") {
    const body = await readJson(req);
    const username = String(body.username || "").trim().toLowerCase();
    const password = String(body.password || "");
    const displayName = String(body.displayName || username).trim().slice(0, 32);
    if (!/^[a-z0-9_]{3,24}$/.test(username)) {
      send(res, 400, { error: "用户名需为 3 到 24 位字母、数字或下划线" });
      return;
    }
    if (password.length < 8 || password.length > 72) {
      send(res, 400, { error: "密码长度需在 8 到 72 位之间" });
      return;
    }
    const id = `usr_${crypto.randomUUID()}`;
    try {
      const inserted = await pool.query(
        `INSERT INTO users (id, username, display_name, password_hash)
         VALUES ($1, $2, $3, $4)
         RETURNING id, username, display_name`,
        [id, username, displayName || username, hashPassword(password)],
      );
      const user = publicUser(inserted.rows[0]);
      send(res, 201, { user, token: signToken({ sub: user.id, username: user.username }) });
    } catch (error) {
      if (error.code === "23505") {
        send(res, 409, { error: "这个用户名已经被使用" });
        return;
      }
      throw error;
    }
    return;
  }

  if (req.method === "POST" && url.pathname === "/login") {
    const body = await readJson(req);
    const username = String(body.username || "").trim().toLowerCase();
    const password = String(body.password || "");
    const found = await pool.query(
      "SELECT id, username, display_name, password_hash FROM users WHERE username = $1",
      [username],
    );
    const row = found.rows[0];
    if (!row || !verifyPassword(password, row.password_hash)) {
      send(res, 401, { error: "用户名或密码不正确" });
      return;
    }
    const user = publicUser(row);
    send(res, 200, { user, token: signToken({ sub: user.id, username: user.username }) });
    return;
  }

  if (req.method === "GET" && url.pathname === "/me") {
    const payload = verifyToken(bearer(req));
    if (!payload) {
      send(res, 401, { error: "请先登录" });
      return;
    }
    const found = await pool.query(
      "SELECT id, username, display_name FROM users WHERE id = $1",
      [payload.sub],
    );
    if (!found.rows[0]) {
      send(res, 401, { error: "请先登录" });
      return;
    }
    send(res, 200, { user: publicUser(found.rows[0]) });
    return;
  }

  send(res, 404, { error: "not_found" });
});

await migrate();
listen(server, port, "user-service");
