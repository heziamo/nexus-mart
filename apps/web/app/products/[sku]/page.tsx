import { Suspense } from "react";
import { ProductDetail } from "@/components/product-detail";

async function ProductBody({ params }: { params: Promise<{ sku: string }> }) {
  const { sku } = await params;
  return <ProductDetail sku={sku} />;
}

export default function ProductDetailPage({ params }: { params: Promise<{ sku: string }> }) {
  return (
    <Suspense fallback={<p className="text-sm text-[#6b5d4d]">正在打开商品…</p>}>
      <ProductBody params={params} />
    </Suspense>
  );
}
