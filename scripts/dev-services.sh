#!/usr/bin/env bash
set -euo pipefail
ROOT="$(cd "$(dirname "$0")/.." && pwd)"
cd "$ROOT/services"

export JWT_SECRET="${JWT_SECRET:-yunting-local-dev-only}"
export INTERNAL_TOKEN="${INTERNAL_TOKEN:-yunting-internal-local}"
export REDIS_URL="${REDIS_URL:-redis://127.0.0.1:6379}"
export USER_DATABASE_URL="${USER_DATABASE_URL:-postgres://yunting:yunting_dev@127.0.0.1:5432/yunting_users}"
export PRODUCT_DATABASE_URL="${PRODUCT_DATABASE_URL:-postgres://yunting:yunting_dev@127.0.0.1:5432/yunting_products}"
export CART_DATABASE_URL="${CART_DATABASE_URL:-postgres://yunting:yunting_dev@127.0.0.1:5432/yunting_carts}"
export INVENTORY_DATABASE_URL="${INVENTORY_DATABASE_URL:-postgres://yunting:yunting_dev@127.0.0.1:5432/yunting_inventory}"
export ORDER_DATABASE_URL="${ORDER_DATABASE_URL:-postgres://yunting:yunting_dev@127.0.0.1:5432/yunting_orders}"
export PAYMENT_DATABASE_URL="${PAYMENT_DATABASE_URL:-postgres://yunting:yunting_dev@127.0.0.1:5432/yunting_payments}"
export USER_URL="${USER_URL:-http://127.0.0.1:8711}"
export PRODUCT_URL="${PRODUCT_URL:-http://127.0.0.1:8712}"
export CART_URL="${CART_URL:-http://127.0.0.1:8713}"
export INVENTORY_URL="${INVENTORY_URL:-http://127.0.0.1:8714}"
export ORDER_URL="${ORDER_URL:-http://127.0.0.1:8715}"
export PAYMENT_URL="${PAYMENT_URL:-http://127.0.0.1:8716}"

mkdir -p "$ROOT/.run"
start_one() {
  local name="$1"
  local file="$2"
  node "$file" >"$ROOT/.run/${name}.log" 2>&1 &
  echo $! >"$ROOT/.run/${name}.pid"
}

start_one user user/index.js
start_one product product/index.js
start_one inventory inventory/index.js
start_one cart cart/index.js
start_one payment payment/index.js
start_one order order/index.js
sleep 0.6
start_one gateway gateway/index.js
echo "services started"
