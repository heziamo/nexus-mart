"use client";

import { useEffect, useState } from "react";
import { useRouter } from "next/navigation";
import { Button } from "@/components/ui/button";
import { api, type Product } from "@/lib/api";
import { formatYuan } from "@/lib/money";

export function ProductDetail({ sku }: { sku: string }) {
  const router = useRouter();
  const [product, setProduct] = useState<Product | null>(null);
  const [available, setAvailable] = useState<number | null>(null);
  const [error, setError] = useState("");
  const [message, setMessage] = useState("");
  const [pending, setPending] = useState(false);

  useEffect(() => {
    api
      .product(sku)
      .then((body) => setProduct(body.product))
      .catch((err: Error) => setError(err.message));
    api
      .stock(sku)
      .then((body) => setAvailable(body.items[0]?.available ?? 0))
      .catch(() => setAvailable(null));
  }, [sku]);

  if (error) return <p className="text-sm text-red-700">{error}</p>;
  if (!product) return <p className="text-sm text-[#6b5d4d]">正在打开商品…</p>;

  return (
    <div className="grid gap-8 md:grid-cols-2">
      <div className="flex min-h-72 items-end rounded-3xl bg-[#d7e4d4] p-6 text-[#234036]">
        <span className="tracking-[0.25em]">{product.sku}</span>
      </div>
      <div className="space-y-4">
        <h1 className="text-3xl">{product.name}</h1>
        <p className="text-xl text-[#8a4b2f]">{formatYuan(product.priceCents)}</p>
        <p className="leading-7 text-[#5c5146]">{product.summary}</p>
        <p className="text-sm text-[#6b5d4d]">{available === null ? "库存读取中" : `当前可售 ${available} 件`}</p>
        {message ? <p className="text-sm text-[#1f3a32]">{message}</p> : null}
        <Button
          disabled={pending || available === 0}
          onClick={async () => {
            setPending(true);
            setMessage("");
            try {
              await api.addToCart(product.sku, 1);
              setMessage("已加入购物车");
            } catch (err) {
              const text = err instanceof Error ? err.message : "加入失败";
              if (text.includes("登录")) router.push("/login");
              else setMessage(text);
            } finally {
              setPending(false);
            }
          }}
        >
          {available === 0 ? "暂时缺货" : pending ? "正在加入…" : "加入购物车"}
        </Button>
      </div>
    </div>
  );
}
