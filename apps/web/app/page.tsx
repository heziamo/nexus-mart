import Link from "next/link";
import { CatalogBrowser } from "@/components/catalog-browser";
import { buttonVariants } from "@/components/ui/button";

export default function HomePage() {
  return (
    <div className="space-y-10">
      <section className="grid gap-6 rounded-3xl bg-[#1f3a32] px-6 py-10 text-[#f7f1e6] md:grid-cols-[1.4fr_0.8fr] md:px-10">
        <div className="space-y-4">
          <p className="text-sm tracking-[0.25em] text-[#d7c4a4]">DAILY OBJECTS</p>
          <h1 className="max-w-xl text-4xl leading-tight font-medium md:text-5xl">把日常用的东西，放回手边。</h1>
          <p className="max-w-lg text-sm leading-7 text-[#e7dccb]">
            云汀只卖能马上用上的器物：一碗茶、一本方格本、一只厚壁杯子。登录后可以把它们放进购物车，并生成订单。
          </p>
          <div className="flex gap-3">
            <Link href="/products" className={buttonVariants({ className: "bg-[#f3e2c4] text-[#1f3a32] hover:bg-[#f3e2c4]/90" })}>
              去逛货架
            </Link>
            <Link href="/login" className={buttonVariants({ variant: "outline", className: "border-[#f3e2c4] bg-transparent text-[#f7f1e6] hover:bg-white/10" })}>
              登录后下单
            </Link>
          </div>
        </div>
        <div className="rounded-2xl bg-[#294940] p-5 text-sm leading-7 text-[#e7dccb]">
          <p>今日可买</p>
          <p className="mt-3 text-2xl text-white">16 件在售</p>
          <p className="mt-4">演示账号 linxia，可直接登录查看购物车与订单。</p>
        </div>
      </section>
      <section className="space-y-4">
        <div className="flex items-end justify-between">
          <h2 className="text-2xl">货架</h2>
          <Link href="/products" className="text-sm text-[#8a4b2f]">
            查看全部
          </Link>
        </div>
        <CatalogBrowser />
      </section>
    </div>
  );
}
