import Redis from "ioredis";

let client;

export function redis() {
  if (!client) {
    const url = process.env.REDIS_URL || "redis://127.0.0.1:6379";
    client = new Redis(url, {
      maxRetriesPerRequest: 1,
      enableReadyCheck: true,
      lazyConnect: false,
    });
    client.on("error", (error) => {
      console.error("redis", error.message);
    });
  }
  return client;
}
