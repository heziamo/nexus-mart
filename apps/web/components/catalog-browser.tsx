"use client";

import { useEffect, useMemo, useState } from "react";
import { Input } from "@/components/ui/input";
import { Button } from "@/components/ui/button";
import { ProductCard } from "@/components/product-card";
import { api, type Product } from "@/lib/api";

const categories = [
  { id: "", name: "全部" },
  { id: "tea", name: "茶与器物" },
  { id: "paper", name: "纸笔" },
  { id: "home", name: "居家" },
  { id: "digital", name: "随身数码" },
];

export function CatalogBrowser({ initialQuery = "" }: { initialQuery?: string }) {
  const [q, setQ] = useState(initialQuery);
  const [category, setCategory] = useState("");
  const [items, setItems] = useState<Product[]>([]);
  const [loading, setLoading] = useState(true);
  const [error, setError] = useState("");

  const query = useMemo(() => {
    const params = new URLSearchParams();
    if (q.trim()) params.set("q", q.trim());
    if (category) params.set("category", category);
    const text = params.toString();
    return text ? `?${text}` : "";
  }, [q, category]);

  useEffect(() => {
    let cancelled = false;
    setLoading(true);
    setError("");
    api
      .catalog(query)
      .then((body) => {
        if (!cancelled) setItems(body.items);
      })
      .catch((err: Error) => {
        if (!cancelled) setError(err.message);
      })
      .finally(() => {
        if (!cancelled) setLoading(false);
      });
    return () => {
      cancelled = true;
    };
  }, [query]);

  return (
    <div className="space-y-6">
      <div className="flex flex-col gap-3 sm:flex-row">
        <Input
          value={q}
          onChange={(event) => setQ(event.target.value)}
          placeholder="搜索龙井、信纸、夜灯"
          className="bg-white"
        />
        <div className="flex flex-wrap gap-2">
          {categories.map((item) => (
            <Button
              key={item.id || "all"}
              size="sm"
              variant={category === item.id ? "default" : "outline"}
              onClick={() => setCategory(item.id)}
            >
              {item.name}
            </Button>
          ))}
        </div>
      </div>
      {loading ? <p className="text-sm text-[#6b5d4d]">正在取出货架上的商品…</p> : null}
      {error ? <p className="text-sm text-red-700">{error}</p> : null}
      {!loading && !error && items.length === 0 ? (
        <p className="rounded-xl border border-dashed border-[#e4d8c4] bg-[#fffaf3] p-8 text-sm text-[#6b5d4d]">
          没有找到符合条件的商品。换个词，或回到全部货架。
        </p>
      ) : null}
      <div className="grid gap-4 sm:grid-cols-2 lg:grid-cols-4">
        {items.map((product) => (
          <ProductCard key={product.sku} product={product} />
        ))}
      </div>
    </div>
  );
}
