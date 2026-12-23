"use client";

import { FormEvent, useEffect, useState } from "react";
import { useRouter } from "next/navigation";
import { Button } from "@/components/ui/button";
import { Label } from "@/components/ui/label";
import { Textarea } from "@/components/ui/textarea";
import { api, type Cart } from "@/lib/api";
import { formatYuan } from "@/lib/money";

export default function CheckoutPage() {
  const router = useRouter();
  const [cart, setCart] = useState<Cart | null>(null);
  const [address, setAddress] = useState("上海市徐汇区漕溪北路 88 号");
  const [error, setError] = useState("");
  const [pending, setPending] = useState(false);

  useEffect(() => {
    api
      .cart()
      .then(setCart)
      .catch((err: Error) => {
        if (err.message.includes("登录")) router.push("/login");
        else setError(err.message);
      });
  }, [router]);

  async function onSubmit(event: FormEvent) {
    event.preventDefault();
    setPending(true);
    setError("");
    try {
      const key = `web-${crypto.randomUUID()}`;
      const body = await api.placeOrder(address, key);
      router.push(`/orders/${body.order.id}`);
    } catch (err) {
      setError(err instanceof Error ? err.message : "下单失败");
    } finally {
      setPending(false);
    }
  }

  if (!cart && !error) return <p className="text-sm text-[#6b5d4d]">正在准备结算…</p>;

  return (
    <form className="mx-auto max-w-xl space-y-5 rounded-2xl border border-[#e4d8c4] bg-[#fffaf3] p-6" onSubmit={onSubmit}>
      <h1 className="text-3xl">确认订单</h1>
      {cart ? (
        <ul className="space-y-2 text-sm">
          {cart.items.map((item) => (
            <li key={item.sku} className="flex justify-between">
              <span>
                {item.name} × {item.quantity}
              </span>
              <span>{formatYuan(item.priceCents * item.quantity)}</span>
            </li>
          ))}
          <li className="flex justify-between border-t border-[#e4d8c4] pt-2 font-medium">
            <span>应付</span>
            <span>{formatYuan(cart.totalCents)}</span>
          </li>
        </ul>
      ) : null}
      <div className="space-y-2">
        <Label htmlFor="address">收货地址</Label>
        <Textarea id="address" value={address} onChange={(event) => setAddress(event.target.value)} />
      </div>
      {error ? <p className="text-sm text-red-700">{error}</p> : null}
      <Button type="submit" disabled={pending || !cart || cart.items.length === 0}>
        {pending ? "正在提交订单…" : "提交并支付"}
      </Button>
    </form>
  );
}
