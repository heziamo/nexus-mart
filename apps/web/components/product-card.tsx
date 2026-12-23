import Link from "next/link";
import { Badge } from "@/components/ui/badge";
import { formatYuan } from "@/lib/money";
import type { Product } from "@/lib/api";

const tones: Record<string, string> = {
  tea: "bg-[#d7e4d4] text-[#234036]",
  paper: "bg-[#efe3cf] text-[#5c4630]",
  home: "bg-[#ead9cf] text-[#5a3b32]",
  digital: "bg-[#d9e0ea] text-[#2c3c52]",
};

export function ProductCard({ product }: { product: Product }) {
  return (
    <Link
      href={`/products/${product.sku}`}
      className="group flex flex-col overflow-hidden rounded-2xl border border-[#e4d8c4] bg-[#fffaf3] shadow-sm transition hover:-translate-y-0.5 hover:shadow-md"
    >
      <div className={`flex h-36 items-end p-4 ${tones[product.category] || "bg-[#ece7df]"}`}>
        <span className="text-xs tracking-[0.2em] opacity-70">{product.sku}</span>
      </div>
      <div className="flex flex-1 flex-col gap-2 p-4">
        <div className="flex items-start justify-between gap-3">
          <h3 className="font-medium text-[#1f3a32]">{product.name}</h3>
          <span className="shrink-0 text-sm text-[#8a4b2f]">{formatYuan(product.priceCents)}</span>
        </div>
        <p className="line-clamp-2 text-sm leading-6 text-[#6b5d4d]">{product.summary}</p>
        {typeof product.available === "number" ? (
          <Badge variant="secondary" className="w-fit bg-[#f0e6d6] text-[#5c4630]">
            库存 {product.available}
          </Badge>
        ) : null}
      </div>
    </Link>
  );
}
