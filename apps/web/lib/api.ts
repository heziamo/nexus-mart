export type Product = {
  sku: string;
  category: string;
  name: string;
  summary: string;
  priceCents: number;
  featured?: boolean;
  available?: number;
};

export type Cart = {
  items: Array<Product & { quantity: number }>;
  totalCents: number;
};

export type Order = {
  id: string;
  status: string;
  totalCents: number;
  address: string;
  createdAt: string;
  items?: Array<{ sku: string; name: string; priceCents: number; quantity: number }>;
};

export type User = {
  id: string;
  username: string;
  displayName: string;
};

async function request<T>(path: string, init?: RequestInit): Promise<T> {
  const response = await fetch(path, {
    ...init,
    headers: {
      "content-type": "application/json",
      ...(init?.headers || {}),
    },
    credentials: "same-origin",
  });
  const body = await response.json().catch(() => ({}));
  if (!response.ok) {
    throw new Error(body.error || "请求失败");
  }
  return body as T;
}

export const api = {
  catalog: (query = "") => request<{ items: Product[] }>(`/api/catalog${query}`),
  product: (sku: string) => request<{ product: Product }>(`/api/products/${sku}`),
  stock: (sku: string) => request<{ items: Array<{ sku: string; available: number }> }>(`/api/stock?skus=${sku}`),
  me: () => request<{ user: User }>("/api/auth/me"),
  login: (username: string, password: string) =>
    request<{ user: User }>("/api/auth/login", {
      method: "POST",
      body: JSON.stringify({ username, password }),
    }),
  register: (username: string, password: string, displayName: string) =>
    request<{ user: User }>("/api/auth/register", {
      method: "POST",
      body: JSON.stringify({ username, password, displayName }),
    }),
  logout: () => request<{ ok: boolean }>("/api/auth/logout", { method: "POST", body: "{}" }),
  cart: () => request<Cart>("/api/cart"),
  addToCart: (sku: string, quantity = 1) =>
    request<Cart>("/api/cart/items", {
      method: "POST",
      body: JSON.stringify({ sku, quantity }),
    }),
  updateCart: (sku: string, quantity: number) =>
    request<Cart>(`/api/cart/items/${sku}`, {
      method: "PATCH",
      body: JSON.stringify({ quantity }),
    }),
  placeOrder: (address: string, idempotencyKey: string) =>
    request<{ order: Order }>("/api/orders", {
      method: "POST",
      headers: { "idempotency-key": idempotencyKey },
      body: JSON.stringify({ address, idempotencyKey }),
    }),
  orders: () => request<{ items: Order[] }>("/api/orders"),
  order: (id: string) => request<{ order: Order }>(`/api/orders/${id}`),
};
