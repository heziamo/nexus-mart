"use client";

import Link from "next/link";
import { useEffect, useState } from "react";
import { useRouter } from "next/navigation";
import { api, type Order } from "@/lib/api";
import { formatYuan, statusLabel } from "@/lib/money";

export default function OrdersPage() {
  const router = useRouter();
  const [orders, setOrders] = useState<Order[] | null>(null);
  const [error, setError] = useState("");

  useEffect(() => {
    api
      .orders()
      .then((body) => setOrders(body.items))
      .catch((err: Error) => {
        if (err.message.includes("登录")) router.push("/login");
        else setError(err.message);
      });
  }, [router]);

  if (error) return <p className="text-sm text-red-700">{error}</p>;
  if (!orders) return <p className="text-sm text-[#6b5d4d]">正在读取订单…</p>;

  return (
    <div className="space-y-4">
      <h1 className="text-3xl">我的订单</h1>
      {orders.length === 0 ? (
        <p className="rounded-2xl border border-dashed border-[#e4d8c4] bg-[#fffaf3] p-8 text-sm">还没有订单。</p>
      ) : (
        orders.map((order) => (
          <Link
            key={order.id}
            href={`/orders/${order.id}`}
            className="block rounded-2xl border border-[#e4d8c4] bg-[#fffaf3] p-4"
          >
            <div className="flex justify-between gap-3">
              <span className="text-sm">{order.id}</span>
              <span>{statusLabel(order.status)}</span>
            </div>
            <p className="mt-2 text-sm text-[#6b5d4d]">
              {formatYuan(order.totalCents)} · {order.address}
            </p>
          </Link>
        ))
      )}
    </div>
  );
}
