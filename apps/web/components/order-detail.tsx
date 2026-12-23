"use client";

import { useEffect, useState } from "react";
import { useRouter } from "next/navigation";
import { api, type Order } from "@/lib/api";
import { formatYuan, statusLabel } from "@/lib/money";

export function OrderDetail({ id }: { id: string }) {
  const router = useRouter();
  const [order, setOrder] = useState<Order | null>(null);
  const [error, setError] = useState("");

  useEffect(() => {
    api
      .order(id)
      .then((body) => setOrder(body.order))
      .catch((err: Error) => {
        if (err.message.includes("登录")) router.push("/login");
        else setError(err.message);
      });
  }, [id, router]);

  if (error) return <p className="text-sm text-red-700">{error}</p>;
  if (!order) return <p className="text-sm text-[#6b5d4d]">正在打开订单…</p>;

  return (
    <div className="space-y-4 rounded-2xl border border-[#e4d8c4] bg-[#fffaf3] p-6">
      <h1 className="text-2xl">订单详情</h1>
      <p className="text-sm text-[#6b5d4d]">{order.id}</p>
      <p>状态：{statusLabel(order.status)}</p>
      <p>地址：{order.address}</p>
      <ul className="space-y-2 text-sm">
        {(order.items || []).map((item) => (
          <li key={item.sku} className="flex justify-between">
            <span>
              {item.name} × {item.quantity}
            </span>
            <span>{formatYuan(item.priceCents * item.quantity)}</span>
          </li>
        ))}
      </ul>
      <p className="font-medium">合计 {formatYuan(order.totalCents)}</p>
    </div>
  );
}
