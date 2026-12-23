"use client";

import Link from "next/link";
import { useEffect, useState } from "react";
import { useRouter } from "next/navigation";
import { Button } from "@/components/ui/button";
import { api, type User } from "@/lib/api";

export function SiteHeader() {
  const router = useRouter();
  const [user, setUser] = useState<User | null>(null);
  const [ready, setReady] = useState(false);

  useEffect(() => {
    api
      .me()
      .then((body) => setUser(body.user))
      .catch(() => setUser(null))
      .finally(() => setReady(true));
  }, []);

  return (
    <header className="border-b border-[#e4d8c4] bg-[#f7f1e6]/90 backdrop-blur">
      <div className="mx-auto flex max-w-6xl items-center justify-between gap-4 px-4 py-4">
        <Link href="/" className="font-heading text-xl tracking-wide text-[#1f3a32]">
          云汀
        </Link>
        <nav className="flex items-center gap-2 text-sm text-[#314840] sm:gap-4">
          <Link href="/products" className="hover:text-[#1f3a32]">
            逛店
          </Link>
          <Link href="/cart" className="hover:text-[#1f3a32]">
            购物车
          </Link>
          <Link href="/orders" className="hover:text-[#1f3a32]">
            订单
          </Link>
          {!ready ? (
            <span className="text-[#7a6a55]">…</span>
          ) : user ? (
            <div className="flex items-center gap-2">
              <span className="hidden sm:inline">{user.displayName}</span>
              <Button
                variant="outline"
                size="sm"
                onClick={async () => {
                  await api.logout();
                  setUser(null);
                  router.push("/");
                  router.refresh();
                }}
              >
                退出
              </Button>
            </div>
          ) : (
            <Button size="sm" onClick={() => router.push("/login")}>
              登录
            </Button>
          )}
        </nav>
      </div>
    </header>
  );
}
