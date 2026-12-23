export function required(name, fallback) {
  const value = process.env[name] ?? fallback;
  if (value === undefined || value === "") {
    throw new Error(`missing env ${name}`);
  }
  return value;
}

export function intEnv(name, fallback) {
  const raw = process.env[name];
  if (raw === undefined || raw === "") return fallback;
  const value = Number(raw);
  if (!Number.isFinite(value)) throw new Error(`invalid env ${name}`);
  return value;
}

export const jwtSecret = () =>
  process.env.JWT_SECRET ||
  (process.env.NODE_ENV === "production" ? "" : "yunting-local-dev-only");

export const internalToken = () =>
  process.env.INTERNAL_TOKEN ||
  (process.env.NODE_ENV === "production" ? "" : "yunting-internal-local");
