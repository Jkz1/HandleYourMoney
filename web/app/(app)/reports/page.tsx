"use client";
import { useState } from "react";
import { qs } from "@/lib/api";
import { useFetch } from "@/lib/hooks";
import { CatTotal, FlowPoint, NetPoint, Tx } from "@/lib/types";
import { fmtDate, monthBounds, monthStr, rupiah, shiftMonth } from "@/lib/format";
import { Empty, PageHeader } from "@/components/common";
import { Skeleton } from "@/components/ui/skeleton";
import { Donut, FlowBars, NetLine } from "@/components/charts";
import { Button } from "@/components/ui/button";
import { Input } from "@/components/ui/input";
import { Card } from "@/components/ui/card";
import { Download, Printer } from "lucide-react";
import { Table, TableBody, TableCell, TableHead, TableHeader, TableRow } from "@/components/ui/table";

type P = "month" | "3m" | "6m" | "year" | "12m" | "custom";

export default function ReportsPage() {
  const now = new Date(), cur = monthStr();
  const [p, setP] = useState<P>("6m");
  const [from, setFrom] = useState(monthBounds(shiftMonth(cur, -5)).from);
  const [to, setTo] = useState(monthBounds(cur).to);
  const [kind, setKind] = useState<"expense" | "income">("expense");

  function preset(x: P) {
    setP(x);
    const end = monthBounds(cur).to;
    if (x === "month") { setFrom(monthBounds(cur).from); setTo(end); }
    if (x === "3m") { setFrom(monthBounds(shiftMonth(cur, -2)).from); setTo(end); }
    if (x === "6m") { setFrom(monthBounds(shiftMonth(cur, -5)).from); setTo(end); }
    if (x === "12m") { setFrom(monthBounds(shiftMonth(cur, -11)).from); setTo(end); }
    if (x === "year") { setFrom(`${now.getFullYear()}-01-01`); setTo(`${now.getFullYear()}-12-31`); }
  }
  const days = from && to ? (new Date(to).getTime() - new Date(from).getTime()) / 86400000 : 0;
  const group = days <= 62 ? "day" : "month";
  const valid = !!from && !!to && from <= to;
  const range = qs({ from, to });
  const flow = useFetch<FlowPoint[]>(valid ? `/reports/cashflow${qs({ from, to, group })}` : null);
  const cats = useFetch<CatTotal[]>(valid ? `/reports/categories${qs({ from, to, kind })}` : null);
  const top = useFetch<Tx[]>(valid ? `/reports/top-expenses${range}` : null);
  const net = useFetch<NetPoint[]>("/reports/networth?months=12");

  const inc = flow.data?.reduce((s, x) => s + x.income, 0) ?? 0;
  const exp = flow.data?.reduce((s, x) => s + x.expense, 0) ?? 0;
  const months = Math.max(1, days / 30.4);
  const catTotal = cats.data?.reduce((s, c) => s + c.total, 0) ?? 0;

  return (
    <div>
      <PageHeader title="Laporan" subtitle={valid ? `${fmtDate(from)} – ${fmtDate(to)}` : undefined}>
        <Button asChild variant="outline"><a href={`/api/export/transactions.csv${range}`} download><Download /> Ekspor CSV</a></Button>
        <Button variant="outline" onClick={() => window.print()}><Printer /> Cetak</Button>
      </PageHeader>

      <Card className="mb-4 flex flex-wrap items-center gap-1.5 print:hidden">
        {([["month", "Bulan ini"], ["3m", "3 bulan"], ["6m", "6 bulan"], ["12m", "12 bulan"], ["year", "Tahun ini"], ["custom", "Kustom"]] as [P, string][]).map(([k, l]) => (
          <Button key={k} size="sm" variant={p === k ? "default" : "outline"} aria-pressed={p === k} onClick={() => (k === "custom" ? setP("custom") : preset(k))}>{l}</Button>
        ))}
        {p === "custom" && <><Input type="date" className="w-auto py-1" value={from} onChange={(e) => setFrom(e.target.value)} aria-label="Dari" /><span className="muted">–</span><Input type="date" className="w-auto py-1" value={to} onChange={(e) => setTo(e.target.value)} aria-label="Sampai" /></>}
      </Card>
      {!valid && <Card className="text-sm text-red-600">Rentang tanggal tidak valid.</Card>}

      <div className="mb-4 grid grid-cols-2 gap-3 lg:grid-cols-4">
        <Card ><div className="text-xs muted">Pemasukan</div><div className="font-bold tabular-nums text-emerald-600 dark:text-emerald-400">{flow.data ? rupiah(inc) : <Skeleton className="h-5 w-28" />}</div></Card>
        <Card ><div className="text-xs muted">Pengeluaran</div><div className="font-bold tabular-nums text-red-600 dark:text-red-400">{flow.data ? rupiah(exp) : <Skeleton className="h-5 w-28" />}</div></Card>
        <Card ><div className="text-xs muted">Selisih</div><div className={`font-bold tabular-nums ${inc - exp < 0 ? "text-red-600" : ""}`}>{flow.data ? rupiah(inc - exp) : <Skeleton className="h-5 w-28" />}</div></Card>
        <Card ><div className="text-xs muted">Rasio tabungan</div>{flow.data ? <><div className="font-bold tabular-nums">{inc > 0 ? Math.round(((inc - exp) / inc) * 100) + "%" : "-"}</div><div className="text-xs muted">rata-rata keluar {rupiah(Math.round(exp / months))}/bln</div></> : <Skeleton className="h-5 w-28" />}</Card>
      </div>

      <div className="grid gap-4 lg:grid-cols-2">
        <Card className="lg:col-span-2">
          <h2 className="mb-2 font-bold">Arus kas {group === "day" ? "harian" : "bulanan"}</h2>
          {flow.data ? <FlowBars data={flow.data} daily={group === "day"} /> : <Skeleton className="h-64 w-full" />}
        </Card>

        <Card >
          <div className="mb-3 flex items-center justify-between">
            <h2 className="font-bold">Per kategori</h2>
            <div className="flex gap-1">{(["expense", "income"] as const).map((k) => <Button key={k} size="sm" variant={kind === k ? "default" : "outline"} aria-pressed={kind === k} onClick={() => setKind(k)}>{k === "expense" ? "Keluar" : "Masuk"}</Button>)}</div>
          </div>
          {!cats.data ? <Skeleton className="mx-auto h-44 w-44 rounded-full" /> : cats.data.length === 0 ? <Empty title="Tidak ada data" /> : <Donut data={cats.data} />}
        </Card>

        <Card >
          <h2 className="mb-3 font-bold">Rincian kategori</h2>
          {!cats.data ? <Skeleton className="h-40 w-full" /> : cats.data.length === 0 ? <Empty title="Tidak ada data" /> : (
            <Table className="w-full text-sm">
              <TableHeader><TableRow><TableHead className="px-0">Kategori</TableHead><TableHead className="text-right">Jml</TableHead><TableHead className="text-right">Total</TableHead><TableHead className="text-right">%</TableHead></TableRow></TableHeader>
              <TableBody >
                {cats.data.map((c, i) => (
                  <TableRow key={i}><TableCell className="py-2">{c.icon} {c.name}</TableCell><TableCell className="py-2 text-right tabular-nums muted">{c.count}</TableCell><TableCell className="py-2 text-right tabular-nums">{rupiah(c.total)}</TableCell><TableCell className="py-2 text-right tabular-nums muted">{catTotal ? Math.round((c.total / catTotal) * 100) : 0}%</TableCell></TableRow>
                ))}
              </TableBody>
            </Table>
          )}
        </Card>

        <Card >
          <h2 className="mb-2 font-bold">Kekayaan bersih (12 bulan)</h2>
          {net.data ? <NetLine data={net.data} /> : <Skeleton className="h-56 w-full" />}
        </Card>

        <Card >
          <h2 className="mb-3 font-bold">10 pengeluaran terbesar</h2>
          {!top.data ? <Skeleton className="h-40 w-full" /> : top.data.length === 0 ? <Empty title="Tidak ada data" /> : (
            <ol className="divide-y divide-slate-100 dark:divide-slate-800">
              {top.data.map((t, i) => (
                <li key={t.id} className="flex items-center gap-3 py-2 text-sm">
                  <span className="w-5 text-center text-xs muted">{i + 1}</span>
                  <div className="min-w-0 flex-1"><div className="truncate">{t.note || t.category_name || "Tanpa kategori"}</div><div className="text-xs muted">{fmtDate(t.date)} · {t.category_name || "Tanpa kategori"}</div></div>
                  <span className="tabular-nums text-red-600 dark:text-red-400">{rupiah(t.amount)}</span>
                </li>
              ))}
            </ol>
          )}
        </Card>
      </div>
    </div>
  );
}
