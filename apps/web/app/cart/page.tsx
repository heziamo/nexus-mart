"use client";

import Link from "next/link";
import { useEffect, useState } from "react";
import { useRouter } from "next/navigation";
import { Button } from "@/components/ui/button";
import { api, type Cart } from "@/lib/api";
import { formatYuan } from "@/lib/money";

export default function CartPage() {
  const router = useRouter();
  const [cart, setCart] = useState<Cart | null>(null);
  const [error, setError] = useState("");

  useEffect(() => {
    api
      .cart()
      .then(setCart)
      .catch((err: Error) => {
        if (err.message.includes("登录")) router.push("/login");
        else setError(err.message);
      });
  }, [router]);

  if (error) return <p className="text-sm text-red-700">{error}</p>;
  if (!cart) return <p className="text-sm text-[#6b5d4d]">正在读取购物车…</p>;

  return (
    <div className="space-y-6">
      <h1 className="text-3xl">购物车</h1>
      {cart.items.length === 0 ? (
        <div className="rounded-2xl border border-dashed border-[#e4d8c4] bg-[#fffaf3] p-8">
          <p>购物车还是空的。</p>
          <Link href="/products" className="mt-3 inline-block text-sm text-[#8a4b2f]">
            去挑一件
          </Link>
        </div>
      ) : (
        <div className="space-y-3">
          {cart.items.map((item) => (
            <div key={item.sku} className="flex items-center justify-between gap-4 rounded-2xl border border-[#e4d8c4] bg-[#fffaf3] p-4">
              <div>
                <p className="font-medium">{item.name}</p>
                <p className="text-sm text-[#6b5d4d]">
                  {formatYuan(item.priceCents)} × {item.quantity}
                </p>
              </div>
              <div className="flex items-center gap-2">
                <Button
                  variant="outline"
                  size="sm"
                  onClick={async () => setCart(await api.updateCart(item.sku, Math.max(0, item.quantity - 1)))}
                >
                  -
                </Button>
                <span>{item.quantity}</span>
                <Button
                  variant="outline"
                  size="sm"
                  onClick={async () => setCart(await api.updateCart(item.sku, Math.min(10, item.quantity + 1)))}
                >
                  +
                </Button>
              </div>
            </div>
          ))}
          <div className="flex items-center justify-between pt-2">
            <p>合计 {formatYuan(cart.totalCents)}</p>
            <Button onClick={() => router.push("/checkout")}>去结算</Button>
          </div>
        </div>
      )}
    </div>
  );
}
