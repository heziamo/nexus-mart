import { Suspense } from "react";
import { OrderDetail } from "@/components/order-detail";

async function OrderBody({ params }: { params: Promise<{ id: string }> }) {
  const { id } = await params;
  return <OrderDetail id={id} />;
}

export default function OrderDetailPage({ params }: { params: Promise<{ id: string }> }) {
  return (
    <Suspense fallback={<p className="text-sm text-[#6b5d4d]">正在打开订单…</p>}>
      <OrderBody params={params} />
    </Suspense>
  );
}
