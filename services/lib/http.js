import http from "node:http";

const MAX_BODY = 64 * 1024;

export function send(res, status, body, headers = {}) {
  const payload = body === undefined ? "" : JSON.stringify(body);
  res.writeHead(status, {
    "content-type": "application/json; charset=utf-8",
    "cache-control": "no-store",
    ...headers,
  });
  res.end(payload);
}

export function readJson(req) {
  return new Promise((resolve, reject) => {
    const chunks = [];
    let size = 0;
    req.on("data", (chunk) => {
      size += chunk.length;
      if (size > MAX_BODY) {
        reject(Object.assign(new Error("payload too large"), { status: 413 }));
        req.destroy();
        return;
      }
      chunks.push(chunk);
    });
    req.on("end", () => {
      if (chunks.length === 0) {
        resolve({});
        return;
      }
      try {
        resolve(JSON.parse(Buffer.concat(chunks).toString("utf8")));
      } catch {
        reject(Object.assign(new Error("invalid json"), { status: 400 }));
      }
    });
    req.on("error", reject);
  });
}

export function createServer(handler) {
  return http.createServer(async (req, res) => {
    const started = process.hrtime.bigint();
    try {
      await handler(req, res);
    } catch (error) {
      const status = error.status || 500;
      if (!res.headersSent) {
        send(res, status, {
          error: status === 500 ? "internal_error" : error.message,
        });
      }
      if (status === 500) {
        console.error(error);
      }
    } finally {
      const ms = Number(process.hrtime.bigint() - started) / 1e6;
      if (!res.headersSent) {
        try {
          res.setHeader("x-response-time", ms.toFixed(1));
        } catch {
          // The response may finish between the headersSent check and setHeader.
        }
      }
    }
  });
}

export function listen(server, port, name) {
  server.keepAliveTimeout = 65_000;
  server.headersTimeout = 66_000;
  server.listen(port, "0.0.0.0", () => {
    console.log(`${name} listening on ${port}`);
  });
}

export function pathOf(req) {
  return new URL(req.url || "/", "http://service.local");
}

export async function fetchJson(url, options = {}) {
  const response = await fetch(url, {
    ...options,
    headers: {
      "content-type": "application/json",
      ...(options.headers || {}),
    },
  });
  const text = await response.text();
  const body = text ? JSON.parse(text) : null;
  if (!response.ok) {
    const error = new Error(body?.error || `upstream ${response.status}`);
    error.status = response.status;
    error.body = body;
    throw error;
  }
  return body;
}
