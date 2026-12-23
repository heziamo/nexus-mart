import pg from "pg";

export function createPool(databaseUrl) {
  return new pg.Pool({
    connectionString: databaseUrl,
    max: Number(process.env.PG_POOL_MAX || 20),
    idleTimeoutMillis: 10_000,
    connectionTimeoutMillis: 3_000,
  });
}

export async function withTx(pool, fn) {
  const client = await pool.connect();
  try {
    await client.query("BEGIN");
    const result = await fn(client);
    await client.query("COMMIT");
    return result;
  } catch (error) {
    try {
      await client.query("ROLLBACK");
    } catch {
      // The connection may already be broken; the original error is what callers need.
    }
    throw error;
  } finally {
    client.release();
  }
}
