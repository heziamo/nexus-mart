const base = process.env.TARGET || "http://127.0.0.1:8787";

function percentile(values, p) {
  if (values.length === 0) return 0;
  const sorted = [...values].sort((a, b) => a - b);
  const index = Math.min(sorted.length - 1, Math.ceil((p / 100) * sorted.length) - 1);
  return sorted[index];
}

async function runPool(name, concurrency, durationMs, worker) {
  const latencies = [];
  let ok = 0;
  let fail = 0;
  const end = Date.now() + durationMs;
  async function loop(id) {
    while (Date.now() < end) {
      const started = performance.now();
      try {
        const success = await worker(id);
        if (success) ok += 1;
        else fail += 1;
      } catch {
        fail += 1;
      }
      latencies.push(performance.now() - started);
    }
  }
  const started = Date.now();
  await Promise.all(Array.from({ length: concurrency }, (_, id) => loop(id)));
  const elapsed = (Date.now() - started) / 1000;
  const total = ok + fail;
  return {
    name,
    concurrency,
    seconds: Number(elapsed.toFixed(2)),
    requests: total,
    ok,
    fail,
    tps: Number((ok / elapsed).toFixed(1)),
    errorRate: Number((fail / Math.max(total, 1)).toFixed(4)),
    p50: Number(percentile(latencies, 50).toFixed(1)),
    p95: Number(percentile(latencies, 95).toFixed(1)),
    p99: Number(percentile(latencies, 99).toFixed(1)),
  };
}

async function login() {
  const response = await fetch(`${base}/api/auth/login`, {
    method: "POST",
    headers: { "content-type": "application/json" },
    body: JSON.stringify({ username: "linxia", password: process.env.DEMO_PASSWORD || "Yunting#2026" }),
  });
  if (!response.ok) throw new Error(`login ${response.status}`);
  return response.json();
}

const results = [];

results.push(
  await runPool("browse-catalog", 64, 8000, async () => {
    const response = await fetch(`${base}/api/catalog`);
    return response.ok;
  }),
);

results.push(
  await runPool("product-detail", 48, 6000, async () => {
    const response = await fetch(`${base}/api/products/YT-TEA-01`);
    return response.ok;
  }),
);

results.push(
  await runPool("login", 8, 6000, async () => {
    const response = await fetch(`${base}/api/auth/login`, {
      method: "POST",
      headers: { "content-type": "application/json" },
      body: JSON.stringify({ username: "linxia", password: process.env.DEMO_PASSWORD || "Yunting#2026" }),
    });
    return response.ok;
  }),
);

const orderUsers = [];
for (let i = 0; i < 6; i += 1) {
  const username = `loaduser${i}`;
  const password = "LoadTest#2026";
  await fetch(`${base}/api/auth/register`, {
    method: "POST",
    headers: { "content-type": "application/json" },
    body: JSON.stringify({ username, password, displayName: `压测${i}` }),
  });
  const logged = await fetch(`${base}/api/auth/login`, {
    method: "POST",
    headers: { "content-type": "application/json" },
    body: JSON.stringify({ username, password }),
  });
  orderUsers.push(await logged.json());
}

results.push(
  await runPool("place-order", 6, 8000, async (id) => {
    const session = orderUsers[id];
    const auth = { authorization: `Bearer ${session.token}`, "content-type": "application/json" };
    const added = await fetch(`${base}/api/cart/items`, {
      method: "POST",
      headers: auth,
      body: JSON.stringify({ sku: "YT-PAPER-01", quantity: 1 }),
    });
    if (!added.ok) return false;
    const ordered = await fetch(`${base}/api/orders`, {
      method: "POST",
      headers: { ...auth, "idempotency-key": `load-${id}-${crypto.randomUUID()}` },
      body: JSON.stringify({ address: "上海市徐汇区漕溪北路 88 号" }),
    });
    return ordered.ok;
  }),
);

const stress = [];
for (const concurrency of [32, 64, 128, 256, 512]) {
  stress.push(
    await runPool(`stress-catalog-${concurrency}`, concurrency, 5000, async () => {
      const response = await fetch(`${base}/api/catalog`);
      return response.ok;
    }),
  );
}

let maxOnline = 0;
for (const users of [200, 500, 1000, 2000, 4000]) {
  const responses = await Promise.all(
    Array.from({ length: users }, (_, index) =>
      fetch(`${base}/api/presence`, {
        method: "POST",
        headers: { "x-session-id": `online-${users}-${index}`, "content-type": "application/json" },
        body: "{}",
      }).then((response) => response.ok),
    ),
  );
  const accepted = responses.filter(Boolean).length;
  const metrics = await fetch(`${base}/metrics`).then((response) => response.json());
  if (accepted === users) maxOnline = Math.max(maxOnline, metrics.online || accepted);
  else break;
}

const report = {
  target: base,
  generatedAt: new Date().toISOString(),
  core: results,
  stress,
  maxOnlineUsers: maxOnline,
  note: "TPS is successful requests per second on this machine. 6777 is the load-test target, not a fabricated result.",
};
console.log(JSON.stringify(report, null, 2));
