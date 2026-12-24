"use client";

import Link from "next/link";
import { usePathname, useRouter } from "next/navigation";
import {
  Sidebar,
  SidebarContent,
  SidebarFooter,
  SidebarGroup,
  SidebarGroupContent,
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
import { Badge } from "@/components/ui/badge";
import { Button } from "@/components/ui/button";
import {
  Activity,
  AlertTriangle,
  FileSearch,
  GitBranch,
  History,
  LayoutDashboard,
  Settings,
  Store,
} from "lucide-react";

const MENUS = [
  { href: "/admin", label: "Dashboard Monitoring", icon: LayoutDashboard },
  { href: "/admin/retry-center", label: "Failed & DLQ Queue", icon: AlertTriangle, badge: "dlq" as const },
  { href: "/admin/unrouted", label: "Unrouted Orders", icon: GitBranch, badge: "unrouted" as const },
  { href: "/admin/transactions", label: "Transactions & Callbacks", icon: FileSearch },
  { href: "/admin/platforms", label: "Platforms & Routing Rules", icon: Store },
  { href: "/admin/vendors", label: "Payment Vendors & Credentials", icon: Activity },
  { href: "/admin/audit", label: "Audit & Replay Logs", icon: History },
  { href: "/admin/settings", label: "Settings & Alerting", icon: Settings },
];

export function AdminShell({
  children,
  counts,
  email,
}: {
  children: React.ReactNode;
  counts: { dlq: number; unrouted: number };
  email: string;
}) {
  const pathname = usePathname();
  const router = useRouter();

  return (
    <SidebarProvider>
      <Sidebar collapsible="icon">
        <SidebarHeader className="px-3 py-4">
          <div className="font-semibold">Orchestrator</div>
          <div className="text-xs text-muted-foreground">Payment Callback</div>
        </SidebarHeader>
        <SidebarContent>
          <SidebarGroup>
            <SidebarGroupContent>
              <SidebarMenu>
                {MENUS.map((item) => (
                  <SidebarMenuItem key={item.href}>
                    <SidebarMenuButton
                      render={<Link href={item.href} />}
                      isActive={pathname === item.href}
                    >
                      <item.icon />
                      <span>{item.label}</span>
                    </SidebarMenuButton>
                    {item.badge === "dlq" && counts.dlq > 0 ? (
                      <SidebarMenuBadge>{counts.dlq}</SidebarMenuBadge>
                    ) : null}
                    {item.badge === "unrouted" && counts.unrouted > 0 ? (
                      <SidebarMenuBadge>{counts.unrouted}</SidebarMenuBadge>
                    ) : null}
                  </SidebarMenuItem>
                ))}
              </SidebarMenu>
            </SidebarGroupContent>
          </SidebarGroup>
        </SidebarContent>
        <SidebarFooter className="p-3 text-xs text-muted-foreground">{email}</SidebarFooter>
      </Sidebar>
      <SidebarInset>
        <header className="flex items-center justify-between gap-3 border-b px-4 py-3">
          <div className="flex items-center gap-2">
            <SidebarTrigger />
            <div>
              <div className="font-medium">Payment Callback Orchestrator</div>
              <div className="text-xs text-muted-foreground">Panel Admin</div>
            </div>
          </div>
          <div className="flex items-center gap-2">
            <Badge variant="secondary">Admin</Badge>
            <ThemeToggle />
            <Button
              type="button"
              variant="outline"
              onClick={async () => {
                await fetch("/api/auth/logout", { method: "POST" });
                router.replace("/login");
                router.refresh();
              }}
            >
              Keluar
            </Button>
          </div>
        </header>
        <div className="flex-1 p-4 md:p-6">{children}</div>
      </SidebarInset>
    </SidebarProvider>
  );
}
