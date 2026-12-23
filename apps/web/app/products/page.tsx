import { CatalogBrowser } from "@/components/catalog-browser";

export default function ProductsPage() {
  return (
    <div className="space-y-6">
      <div>
        <h1 className="text-3xl">全部商品</h1>
        <p className="mt-2 text-sm text-[#6b5d4d]">按类别筛选，或直接搜索名称和简介。</p>
      </div>
      <CatalogBrowser />
    </div>
  );
}
