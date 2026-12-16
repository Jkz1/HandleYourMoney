"use client";
import Link from "next/link";
import { useEffect, useState } from "react";
import { api } from "@/lib/api";
import { useFetch } from "@/lib/hooks";
import { Dashboard } from "@/lib/types";
import { compact, fmtDate, FREQ, monthLabel, monthStr, relativeDay, rupiah } from "@/lib/format";
import { Amount, Empty, ErrorBox, Loading, MonthNav, PageHeader, Progress, useToast } from "@/components/common";
import { DailyArea, Donut, FlowBars } from "@/components/charts";
import { TxItem } from "@/components/txitem";
import { Button } from "@/components/ui/button";
import { Card } from "@/components/ui/card";
import { ArrowDown, ArrowLeftRight, ArrowUp, Repeat } from "lucide-react";

function Delta({ cur, prev, good }: { cur: number; prev: number; good: "up" | "down" }) {
  if (!prev) return <span className="text-xs muted">belum ada data bulan lalu</span>;
  const pct = Math.round(((cur - prev) / prev) * 100);
  if (pct === 0) return <span className="text-xs muted">sama dengan bulan lalu</span>;
  const up = pct > 0, isGood = (good === "up") === up;
  return <span className={`inline-flex items-center gap-1 text-xs ${isGood ? "text-emerald-600" : "text-red-600"}`}>{up ? <ArrowUp className="size-3" aria-hidden /> : <ArrowDown className="size-3" aria-hidden />}{Math.abs(pct)}% vs bulan lalu</span>;
}

export default function DashboardPage() {
  const [month, setMonth] = useState(monthStr());
  const { data, error, loading, reload } = useFetch<Dashboard>(`/dashboard?month=${month}`);
  const { toast } = useToast();

  useEffect(() => {
    const h = () => reload();
    window.addEventListener("tx-changed", h);
    return () => window.removeEventListener("tx-changed", h);
  }, [reload]);

  async function act(id: number, what: "post" | "skip") {
    try { await api(`/recurring/${id}/${what}`, { method: "POST" }); toast(what === "post" ? "Transaksi diposting" : "Dilewati"); reload(); }
    catch (e: any) { toast(e.message, "err"); }
  }

  if (!data) return <>{error ? <ErrorBox error={error} retry={reload} /> : <Loading />}</>;
  const d = data, balance = d.income - d.expense;
  const rate = d.income > 0 ? Math.round((balance / d.income) * 100) : null;
  const dueNow = d.upcoming.filter((u) => u.next_date <= d.today);
  const overBudget = d.budgets.items.filter((b) => b.spent > b.amount);

  const SecHead = ({ title, href, link = "Kelola" }: { title: string; href?: string; link?: string }) => (
    <div className="mb-3 flex items-baseline justify-between gap-3">
      <h2 className="text-xl font-bold">{title}</h2>
      {href && <Link href={href} className="text-sm text-brand-600 underline-offset-4 hover:underline max-md:-my-3 max-md:py-3">{link}</Link>}
    </div>
  );

  return (
    <div className={loading ? "opacity-70 transition" : ""}>
      <PageHeader title="Dashboard" subtitle={monthLabel(month)}>
        <MonthNav month={month} onChange={setMonth} />
      </PageHeader>

      {/* Baris 1: satu panel fokus (kekayaan bersih) + buku kas bulan ini */}
      <div className="mb-8 grid gap-5 lg:grid-cols-[1.5fr_1fr]">
        <section className="panel flex flex-col justify-between">
          <div>
            <div className="text-sm panel-muted">Kekayaan bersih</div>
            <div className="num mt-1 text-3xl font-extrabold sm:text-4xl lg:text-5xl xl:text-6xl">{rupiah(d.net_worth)}</div>
            <div className="mt-1 text-sm panel-muted">{d.accounts.filter((a) => !a.archived).length} akun aktif</div>
          </div>
          <div className="mt-8 flex flex-wrap items-end justify-between gap-x-8 gap-y-2 border-t border-white/25 pt-3">
            <div>
              <div className="text-sm panel-muted">{balance >= 0 ? "Selisih bulan ini" : "Defisit bulan ini"}</div>
              <div className={`num text-2xl font-semibold ${balance < 0 ? "text-red-200" : ""}`}>{rupiah(balance)}</div>
            </div>
            <div className="text-sm panel-muted">{rate === null ? "Belum ada pemasukan" : `Rasio tabungan ${rate}%`}</div>
          </div>
        </section>

        <section className="sheet">
          <h2 className="mb-1 text-xl font-bold">Bulan ini</h2>
          <div className="ledger">
            <div className="py-3">
              <div className="text-sm muted">Pemasukan</div>
              <div className="num text-3xl font-extrabold text-emerald-600 dark:text-emerald-400">{rupiah(d.income)}</div>
              <Delta cur={d.income} prev={d.prev_income} good="up" />
            </div>
            <div className="py-3">
              <div className="text-sm muted">Pengeluaran</div>
              <div className="num text-3xl font-extrabold text-red-600 dark:text-red-400">{rupiah(d.expense)}</div>
              <Delta cur={d.expense} prev={d.prev_expense} good="down" />
            </div>
          </div>
        </section>
      </div>

      {(dueNow.length > 0 || overBudget.length > 0) && (
        <div className="mb-8 space-y-2">
          {overBudget.length > 0 && (
            <div className="rounded-md border border-red-200 bg-red-50 px-4 py-2 text-sm text-red-800 dark:border-red-900 dark:bg-red-950 dark:text-red-200" role="alert">
              <b>Anggaran terlampaui:</b> {overBudget.map((b) => `${b.category_icon} ${b.category_name} (+${compact(b.spent - b.amount)})`).join(", ")}
            </div>
          )}
          {dueNow.length > 0 && (
            <div className="rounded-md border border-slate-300 bg-white px-4 py-2 text-sm dark:border-slate-700 dark:bg-slate-900" role="status">
              <b>{dueNow.length} transaksi berulang</b> sudah jatuh tempo, lihat daftar Tagihan di bawah.
            </div>
          )}
        </div>
      )}

      {/* Baris 2: grafik lebar di kiri, rincian sempit di kanan */}
      <div className="mb-8 grid gap-5 lg:grid-cols-[2fr_1fr]">
        <section className="sheet">
          <SecHead title="Arus kas 6 bulan terakhir" />
          <FlowBars data={d.cashflow} />
        </section>
        <Card >
          <h2 className="mb-3 text-xl font-bold">Pengeluaran per kategori</h2>
          {d.categories.length ? <Donut data={d.categories} /> : <Empty title="Belum ada pengeluaran bulan ini" />}
        </Card>
      </div>

      {/* Baris 3: susunan dibalik, daftar sempit di kiri, grafik lebar di kanan */}
      <div className="mb-8 grid gap-5 lg:grid-cols-[1fr_2fr]">
        <Card >
          <SecHead title="Anggaran" href="/budgets" />
          {d.budgets.items.length === 0 ? (
            <Empty title="Belum ada anggaran">Atur batas pengeluaran per kategori di menu Anggaran.</Empty>
          ) : (
            <>
              <div className="mb-4 text-sm">
                <div className="mb-1 font-medium">Total terpakai</div>
                <Progress value={d.budgets.total_spent} max={d.budgets.total_budget} />
                <div className="mt-1 text-xs tabular-nums muted">{rupiah(d.budgets.total_spent)} / {rupiah(d.budgets.total_budget)}</div>
              </div>
              <ul className="space-y-3">
                {d.budgets.items.slice(0, 5).map((b) => (
                  <li key={b.id} className="text-sm">
                    <div className="mb-1">{b.category_icon} {b.category_name}</div>
                    <Progress value={b.spent} max={b.amount} />
                    <div className={`mt-1 text-xs tabular-nums ${b.spent > b.amount ? "text-red-600" : "muted"}`}>{rupiah(b.spent)} / {rupiah(b.amount)}</div>
                  </li>
                ))}
              </ul>
            </>
          )}
        </Card>
        <section className="sheet">
          <SecHead title="Pengeluaran harian" />
          <DailyArea data={d.daily} />
        </section>
      </div>

      {/* Baris 4: daftar transaksi tanpa bingkai (3 bagian) + tagihan dalam kartu (2 bagian) */}
      <div className="mb-8 grid gap-5 lg:grid-cols-5">
        <section className="sheet lg:col-span-3">
          <SecHead title="Transaksi terbaru" href="/transactions" link="Semua" />
          {d.recent.length === 0 ? <Empty title="Belum ada transaksi">Tekan tombol + untuk mencatat transaksi pertama.</Empty> : (
            <ul className="ledger">{d.recent.map((t) => <li key={t.id}><TxItem tx={t} /></li>)}</ul>
          )}
        </section>

        <Card className="lg:col-span-2">
          <SecHead title="Tagihan dan berulang" href="/recurring" />
          {d.upcoming.length === 0 ? <Empty title="Tidak ada jadwal dalam 14 hari ke depan" /> : (
            <ul className="ledger">
              {d.upcoming.map((u) => (
                <li key={u.id} className="flex flex-wrap items-center gap-x-3 gap-y-2 py-2.5 text-sm">
                  {u.category_icon ? <span className="text-xl" aria-hidden>{u.category_icon}</span> : u.kind === "transfer" ? <ArrowLeftRight className="size-5 text-muted-foreground" aria-hidden /> : <Repeat className="size-5 text-muted-foreground" aria-hidden />}
                  <div className="min-w-0 flex-1 basis-32">
                    <div className="truncate font-medium">{u.note || u.category_name || "Transfer"}</div>
                    <div className={`text-xs ${u.next_date < d.today ? "text-red-600" : "muted"}`}>{fmtDate(u.next_date)} · {relativeDay(u.next_date, d.today)} · tiap {u.interval_n > 1 ? u.interval_n + " " : ""}{FREQ[u.frequency]}</div>
                  </div>
                  <Amount value={u.amount} kind={u.kind} />
                  {!u.auto_post && u.next_date <= d.today && (
                    <div className="flex basis-full gap-1 pl-9">
                      <Button variant="default" size="sm" onClick={() => act(u.id, "post")}>Posting</Button>
                      <Button variant="outline" size="sm" onClick={() => act(u.id, "skip")}>Lewati</Button>
                    </div>
                  )}
                </li>
              ))}
            </ul>
          )}
        </Card>
      </div>

      {/* Baris 5: dua kolom datar dipisah garis tegak */}
      <div className="grid gap-8 lg:grid-cols-2 lg:gap-0 lg:divide-x lg:divide-slate-300 dark:lg:divide-slate-800">
        <section className="sheet lg:pr-8">
          <SecHead title="Akun" href="/accounts" />
          <ul className="ledger">
            {d.accounts.filter((a) => !a.archived).map((a) => (
              <li key={a.id} className="flex items-center gap-3 py-2 text-sm">
                <span className="h-3 w-3 rounded-sm" style={{ background: a.color }} aria-hidden />
                <span className="flex-1">{a.name}</span>
                <span className={`tabular-nums ${a.balance < 0 ? "text-red-600" : ""}`}>{rupiah(a.balance)}</span>
              </li>
            ))}
          </ul>
        </section>

        <section className="sheet lg:pl-8">
          <SecHead title="Target tabungan" href="/goals" />
          {d.goals.length === 0 ? <Empty title="Belum ada target" /> : (
            <ul className="space-y-3">
              {d.goals.map((g) => (
                <li key={g.id} className="text-sm">
                  <div className="mb-1 flex justify-between"><span>{g.icon} {g.name}</span><span className="tabular-nums muted">{Math.min(100, Math.round((g.saved / g.target_amount) * 100))}%</span></div>
                  <Progress value={g.saved} max={g.target_amount} color={g.color} warn={false} />
                </li>
              ))}
            </ul>
          )}
          {(d.debt_total > 0 || d.receivable_total > 0) && (
            <Link href="/debts" className="mt-4 grid grid-cols-2 gap-2 border-t border-dotted border-slate-300 pt-3 text-sm dark:border-slate-700">
              <div><div className="text-xs muted">Utang saya</div><div className="num text-lg font-extrabold tabular-nums text-red-600">{rupiah(d.debt_total)}</div></div>
              <div><div className="text-xs muted">Piutang</div><div className="num text-lg font-extrabold tabular-nums text-emerald-600">{rupiah(d.receivable_total)}</div></div>
            </Link>
          )}
        </section>
      </div>
    </div>
  );
}
