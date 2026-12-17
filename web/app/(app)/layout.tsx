"use client";
import Link, { useLinkStatus } from "next/link";
import { usePathname, useRouter } from "next/navigation";
import { ReactNode, useEffect, useRef, useState } from "react";
import { prefetchPage } from "@/lib/prefetch";
import { ChartColumn, Loader2, Gauge, HandCoins, Landmark, LayoutDashboard, Menu, Receipt, Repeat, Settings, Tags, Target, type LucideIcon } from "lucide-react";
import { QueryClientProvider } from "@tanstack/react-query";
import { api } from "@/lib/api";
import { queryClient } from "@/lib/query";
import { User } from "@/lib/types";
import { MasterProvider } from "@/components/master";
import { ToastProvider, Loading, Wordmark } from "@/components/common";
import { QuickAdd } from "@/components/quickadd";
import { Button } from "@/components/ui/button";
import { Sheet, SheetContent, SheetDescription, SheetHeader, SheetTitle } from "@/components/ui/sheet";

// Ikon lucide, satu per menu, bergaya garis tipis seragam. Dipilih agar bentuknya menjelaskan isi menu:
// papan = Dashboard, struk = Transaksi, bank = Akun, pengukur = Anggaran, panah ulang = Berulang,
// sasaran = Target, tangan+koin = Utang & Piutang, grafik batang = Laporan, label = Kategori, roda gigi = Pengaturan.
const NAV: { href: string; label: string; group: string; icon: LucideIcon }[] = [
  { href: "/", label: "Dashboard", group: "Harian", icon: LayoutDashboard },
  { href: "/transactions", label: "Transaksi", group: "Harian", icon: Receipt },
  { href: "/accounts", label: "Akun", group: "Harian", icon: Landmark },
  { href: "/budgets", label: "Anggaran", group: "Rencana", icon: Gauge },
  { href: "/recurring", label: "Berulang", group: "Rencana", icon: Repeat },
  { href: "/goals", label: "Target", group: "Rencana", icon: Target },
  { href: "/debts", label: "Utang & Piutang", group: "Rencana", icon: HandCoins },
  { href: "/reports", label: "Laporan", group: "Catatan", icon: ChartColumn },
  { href: "/categories", label: "Kategori", group: "Catatan", icon: Tags },
  { href: "/settings", label: "Pengaturan", group: "Catatan", icon: Settings },
];
const GROUPS = ["Harian", "Rencana", "Catatan"];

/** Ikon menu; berganti spinner selama perpindahan ke halaman itu berlangsung. */
function NavIcon({ Icon, className }: { Icon: LucideIcon; className: string }) {
  const { pending } = useLinkStatus();
  return pending
    ? <Loader2 className={`${className} animate-spin motion-reduce:animate-none`} strokeWidth={1.75} aria-hidden />
    : <Icon className={className} strokeWidth={1.75} aria-hidden />;
}

const MOBILE = ["/", "/transactions", "/budgets", "/reports"];

export default function AppLayout({ children }: { children: ReactNode }) {
  const [user, setUser] = useState<User | null>(null);
  const router = useRouter();
  const path = (usePathname() || "/").replace(/\/$/, "") || "/";
  const [menu, setMenu] = useState(false);
  const menuBtn = useRef<HTMLButtonElement>(null);

  useEffect(() => {
    api<User>("/auth/me").then(setUser).catch(() => router.replace("/login"));
  }, [router]);
  useEffect(() => setMenu(false), [path]);

  if (!user) return <div className="flex min-h-screen items-center justify-center"><Loading /></div>;

  const link = (n: (typeof NAV)[number]) => {
    const active = n.href === "/" ? path === "/" : path.startsWith(n.href);
    const Icon = n.icon;
    return (
      <Link key={n.href} href={n.href} aria-current={active ? "page" : undefined}
        onMouseEnter={() => prefetchPage(n.href)} onFocus={() => prefetchPage(n.href)} onTouchStart={() => prefetchPage(n.href)}
        className={`flex items-center gap-3 rounded-md px-3 py-2 text-sm transition ${active ? "bg-slate-900 font-semibold text-white dark:bg-slate-100 dark:text-slate-900" : "text-slate-600 hover:bg-slate-200/60 dark:text-slate-300 dark:hover:bg-slate-800"}`}>
        <NavIcon Icon={Icon} className="size-[18px] shrink-0" />
        {n.label}
      </Link>
    );
  };
  const groups = () => GROUPS.map((g) => (
    <div key={g} className="mb-4">
      <div className="mb-1 px-3 text-sm italic text-slate-500 dark:text-slate-400" style={{ fontFamily: "var(--font-display)" }}>{g}</div>
      <div className="flex flex-col gap-0.5">{NAV.filter((n) => n.group === g).map((n) => link(n))}</div>
    </div>
  ));

  return (
    <QueryClientProvider client={queryClient}>
    <MasterProvider user={user}>
      <ToastProvider>
        <div className="min-h-screen md:flex">
          {/* sidebar desktop */}
          <aside className="sticky top-0 hidden h-screen w-60 shrink-0 flex-col border-r border-slate-200 bg-slate-100 p-4 dark:border-slate-800 dark:bg-slate-900 md:flex">
            <div className="mb-8 px-3 pt-1"><Wordmark /></div>
            <nav className="flex-1 overflow-y-auto" aria-label="Menu utama">{groups()}</nav>
            <div className="mt-3 truncate border-t border-slate-300 px-3 pt-3 text-xs muted dark:border-slate-800">{user.name || user.email}</div>
          </aside>

          {/* header mobile */}
          <header className="sticky top-0 z-30 flex items-center justify-between border-b border-slate-200 bg-slate-50 px-4 py-3 dark:border-slate-800 dark:bg-slate-950 md:hidden">
            <Wordmark />
            <Button ref={menuBtn} variant="outline" size="sm" onClick={() => setMenu(true)} aria-label="Buka menu"><Menu />Menu</Button>
          </header>

          {/* menu samping mobile: Sheet ShadCN (fokus terkunci, Escape dan klik di luar menutup) */}
          <Sheet open={menu} onOpenChange={setMenu}>
            <SheetContent side="right" onCloseAutoFocus={(e) => { e.preventDefault(); menuBtn.current?.focus(); }} className="w-64 overflow-y-auto bg-slate-100 p-4 dark:bg-slate-900 md:hidden">
              <SheetHeader className="mb-2 p-0 pl-3 text-left">
                <SheetTitle className="sr-only">Menu</SheetTitle>
                <SheetDescription className="sr-only">Daftar halaman myFinance</SheetDescription>
                <Wordmark />
              </SheetHeader>
              <nav aria-label="Menu">{groups()}</nav>
            </SheetContent>
          </Sheet>

          <main className="min-w-0 flex-1 px-4 pb-28 pt-5 md:px-8 md:pb-28">
            <div className="mx-auto max-w-6xl">{children}</div>
          </main>

          {/* navigasi bawah mobile */}
          <nav className="fixed inset-x-0 bottom-0 z-30 grid grid-cols-5 border-t border-slate-300 bg-slate-100 dark:border-slate-800 dark:bg-slate-900 md:hidden" aria-label="Navigasi cepat">
            {MOBILE.slice(0, 2).map((h) => { const n = NAV.find((x) => x.href === h)!; return <MobileLink key={h} n={n} path={path} />; })}
            <div className="flex items-center justify-center"><QuickAdd fab /></div>
            {MOBILE.slice(2).map((h) => { const n = NAV.find((x) => x.href === h)!; return <MobileLink key={h} n={n} path={path} />; })}
          </nav>
          <div className="fixed bottom-6 right-6 z-30 hidden md:block"><QuickAdd /></div>
        </div>
      </ToastProvider>
    </MasterProvider>
    </QueryClientProvider>
  );
}

function MobileLink({ n, path }: { n: (typeof NAV)[number]; path: string }) {
  const active = n.href === "/" ? path === "/" : path.startsWith(n.href);
  const Icon = n.icon;
  return (
    <Link href={n.href} aria-current={active ? "page" : undefined}
      onTouchStart={() => prefetchPage(n.href)}
      className={`-mt-px flex min-h-14 flex-col items-center justify-center gap-0.5 border-t-2 px-1 text-[11px] ${active ? "border-slate-900 font-semibold text-slate-900 dark:border-slate-100 dark:text-slate-100" : "border-transparent muted"}`}>
      <NavIcon Icon={Icon} className="size-5" />
      {n.label.split(" ")[0]}
    </Link>
  );
}
