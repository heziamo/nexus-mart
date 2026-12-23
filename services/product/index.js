import { createPool } from "../lib/db.js";
import { createServer, listen, pathOf, send } from "../lib/http.js";
import { redis } from "../lib/redis.js";
import { intEnv, required } from "../lib/env.js";
import { categories, products } from "../catalog.js";

const pool = createPool(required("PRODUCT_DATABASE_URL", "postgres://yunting:yunting_dev@127.0.0.1:5432/yunting_products"));
const port = intEnv("PORT", 8712);
const cache = redis();

async function migrate() {
  await pool.query(`
    CREATE TABLE IF NOT EXISTS products (
      sku TEXT PRIMARY KEY,
      category TEXT NOT NULL,
      name TEXT NOT NULL,
      summary TEXT NOT NULL,
      price_cents INTEGER NOT NULL,
      featured BOOLEAN NOT NULL DEFAULT false
    )
  `);
  await pool.query(`CREATE INDEX IF NOT EXISTS products_category_idx ON products (category)`);
  for (const [index, product] of products.entries()) {
    await pool.query(
      `INSERT INTO products (sku, category, name, summary, price_cents, featured)
       VALUES ($1, $2, $3, $4, $5, $6)
       ON CONFLICT (sku) DO UPDATE SET
         category = EXCLUDED.category,
         name = EXCLUDED.name,
         summary = EXCLUDED.summary,
         price_cents = EXCLUDED.price_cents,
         featured = EXCLUDED.featured`,
      [product.sku, product.category, product.name, product.summary, product.priceCents, index < 4],
    );
  }
}

function mapProduct(row) {
  return {
    sku: row.sku,
    category: row.category,
    name: row.name,
    summary: row.summary,
    priceCents: row.price_cents,
    featured: row.featured,
  };
}

async function cached(key, ttl, loader) {
  try {
    const hit = await cache.get(key);
    if (hit) return JSON.parse(hit);
  } catch {
    // Cache is an optimization. A Redis outage should still return catalog data.
  }
  const value = await loader();
  try {
    await cache.set(key, JSON.stringify(value), "EX", ttl);
  } catch {
    // Ignore cache write failures for the same reason.
  }
  return value;
}

const server = createServer(async (req, res) => {
  const url = pathOf(req);

  if (req.method === "GET" && url.pathname === "/health") {
    await pool.query("SELECT 1");
    send(res, 200, { ok: true, service: "product" });
    return;
  }

  if (req.method === "GET" && url.pathname === "/categories") {
    send(res, 200, { categories });
    return;
  }

  if (req.method === "GET" && url.pathname === "/products") {
    const q = (url.searchParams.get("q") || "").trim().slice(0, 40);
    const category = (url.searchParams.get("category") || "").trim();
    const key = `products:list:${category}:${q}`;
    const items = await cached(key, 30, async () => {
      const found = await pool.query(
        `SELECT sku, category, name, summary, price_cents, featured
         FROM products
         WHERE ($1 = '' OR category = $1)
           AND ($2 = '' OR name ILIKE '%' || $2 || '%' OR summary ILIKE '%' || $2 || '%')
         ORDER BY featured DESC, sku ASC`,
        [category, q],
      );
      return found.rows.map(mapProduct);
    });
    send(res, 200, { items });
    return;
  }

  const detail = url.pathname.match(/^\/products\/([A-Z0-9-]+)$/);
  if (req.method === "GET" && detail) {
    const sku = detail[1];
    const product = await cached(`products:sku:${sku}`, 60, async () => {
      const found = await pool.query(
        `SELECT sku, category, name, summary, price_cents, featured FROM products WHERE sku = $1`,
        [sku],
      );
      return found.rows[0] ? mapProduct(found.rows[0]) : null;
    });
    if (!product) {
      send(res, 404, { error: "商品不存在" });
      return;
    }
    send(res, 200, { product });
    return;
  }

  send(res, 404, { error: "not_found" });
});

await migrate();
listen(server, port, "product-service");
