"use client";

import Link from "next/link";
import { usePathname, useRouter } from "next/navigation";
import {
  Activity,
  AlertTriangle,
  Building2,
  ClipboardList,
  LayoutDashboard,
  LogOut,
  RefreshCcw,
  Settings,
  Store,
  Unplug,
} from "lucide-react";
import { Badge } from "@/components/ui/badge";
import { Button } from "@/components/ui/button";
import {
  Sidebar,
  SidebarContent,
  SidebarFooter,
  SidebarGroup,
  SidebarGroupContent,
  SidebarGroupLabel,
  SidebarHeader,
  SidebarInset,
  SidebarMenu,
  SidebarMenuBadge,
  SidebarMenuButton,
  SidebarMenuItem,
  SidebarProvider,
  SidebarTrigger,
} from "@/components/ui/sidebar";
import { ThemeToggle } from "@/components/shared/theme-toggle";
import { Separator } from "@/components/ui/separator";

const MENUS = [
  { href: "/admin", label: "Dashboard", icon: LayoutDashboard },
  { href: "/admin/retry-center", label: "Retry & DLQ", icon: RefreshCcw, badge: "retry" as const },
  { href: "/admin/unrouted", label: "Unrouted", icon: Unplug, badge: "unrouted" as const },
  { href: "/admin/transactions", label: "Transaksi", icon: ClipboardList },
  { href: "/admin/platforms", label: "Platform & Routing", icon: Building2 },
  { href: "/admin/vendors", label: "Vendor", icon: Store },
  { href: "/admin/audit", label: "Audit Logs", icon: Activity },
  { href: "/admin/settings", label: "Settings", icon: Settings },
];

export function AppShell({
  children,
  counts,
}: {
  children: React.ReactNode;
  counts: { retrying: number; unrouted: number; dlq?: number };
}) {
  const pathname = usePathname();
  const router = useRouter();

  async function logout() {
    await fetch("/api/auth/logout", { method: "POST" });
    router.push("/login");
    router.refresh();
  }

  return (
    <SidebarProvider>
      <Sidebar collapsible="icon">
        <SidebarHeader className="px-3 py-4">
          <div className="flex items-center gap-2">
            <div className="flex size-8 items-center justify-center rounded-lg bg-primary text-primary-foreground text-xs font-semibold">
              CO
            </div>
            <div className="min-w-0 group-data-[collapsible=icon]:hidden">
              <p className="truncate text-sm font-semibold">Callback Orchestrator</p>
              <p className="truncate text-xs text-muted-foreground">Admin Panel</p>
            </div>
          </div>
        </SidebarHeader>
        <SidebarContent>
          <SidebarGroup>
            <SidebarGroupLabel>Menu</SidebarGroupLabel>
            <SidebarGroupContent>
              <SidebarMenu>
                {MENUS.map((item) => {
                  const active = item.href === "/admin" ? pathname === "/admin" : pathname.startsWith(item.href);
                  const badgeValue =
                    item.badge === "retry"
                      ? counts.retrying
                      : item.badge === "unrouted"
                        ? counts.unrouted
                        : 0;
                  return (
                    <SidebarMenuItem key={item.href}>
                      <SidebarMenuButton asChild isActive={active} tooltip={item.label}>
                        <Link href={item.href}>
                          <item.icon />
                          <span>{item.label}</span>
                        </Link>
                      </SidebarMenuButton>
                      {badgeValue > 0 ? <SidebarMenuBadge>{badgeValue}</SidebarMenuBadge> : null}
                    </SidebarMenuItem>
                  );
                })}
              </SidebarMenu>
            </SidebarGroupContent>
          </SidebarGroup>
        </SidebarContent>
        <SidebarFooter>
          <p className="px-2 text-xs text-muted-foreground group-data-[collapsible=icon]:hidden">Role tunggal: Admin</p>
        </SidebarFooter>
      </Sidebar>
      <SidebarInset>
        <header className="flex h-14 items-center gap-2 border-b px-3 md:px-4">
          <SidebarTrigger className="hidden md:inline-flex" />
          <Separator orientation="vertical" className="hidden h-6 md:block" />
          <div className="flex min-w-0 flex-1 items-center gap-2">
            <span className="truncate font-medium">Callback Orchestrator</span>
            <Badge variant="secondary" className="hidden sm:inline-flex">Midtrans production</Badge>
            <Badge>Admin</Badge>
          </div>
          <ThemeToggle />
          <Button variant="outline" size="sm" onClick={logout}>
            <LogOut />
            Keluar
          </Button>
        </header>
        <div className="flex gap-2 overflow-x-auto border-b px-3 py-2 md:hidden">
          {MENUS.map((item) => {
            const active = item.href === "/admin" ? pathname === "/admin" : pathname.startsWith(item.href);
            return (
              <Link
                key={item.href}
                href={item.href}
                className={`whitespace-nowrap rounded-full border px-3 py-1 text-xs ${active ? "bg-primary text-primary-foreground" : "bg-background"}`}
              >
                {item.label}
                {item.badge === "retry" && counts.retrying > 0 ? ` (${counts.retrying})` : ""}
                {item.badge === "unrouted" && counts.unrouted > 0 ? ` (${counts.unrouted})` : ""}
              </Link>
            );
          })}
        </div>
        <div className="flex-1 p-4 md:p-6">{children}</div>
      </SidebarInset>
    </SidebarProvider>
  );
}

export function DbMissing() {
  return (
    <div className="rounded-xl border border-dashed p-6">
      <div className="flex items-center gap-2 font-medium">
        <AlertTriangle className="size-4" />
        Database belum terhubung
      </div>
      <p className="mt-2 text-sm text-muted-foreground">
        Isi `DATABASE_URL` Neon, jalankan `npm run db:migrate` dan `npm run db:seed`, lalu muat ulang halaman.
      </p>
    </div>
  );
}
