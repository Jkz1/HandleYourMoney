"use client";
import { FormEvent, useState } from "react";
import { api } from "@/lib/api";
import { useFetch } from "@/lib/hooks";
import { Budget, Budgets } from "@/lib/types";
import { monthLabel, monthStr, rupiah, shiftMonth } from "@/lib/format";
import { Empty, ErrorBox, ErrorText, Field, Loading, Modal, MoneyInput, MonthNav, PageHeader, Progress, useToast } from "@/components/common";
import { useMaster } from "@/components/master";
import { Button } from "@/components/ui/button";
import { Card } from "@/components/ui/card";
import { NativeSelect, NativeSelectOption } from "@/components/ui/native-select";
import { Plus } from "lucide-react";

export default function BudgetsPage() {
  const { categories } = useMaster();
  const { toast } = useToast();
  const [month, setMonth] = useState(monthStr());
  const { data, error, reload, setData } = useFetch<Budgets>(`/budgets?period=${month}`);
  const [edit, setEdit] = useState<{ category_id: number; amount: number } | null>(null);

  async function copyPrev() {
    try { const r = await api<Budgets>("/budgets/copy", { body: { from: shiftMonth(month, -1), to: month } }); setData(r); toast("Anggaran disalin dari bulan lalu"); }
    catch (e: any) { toast(e.message, "err"); }
  }
  if (!data) return error ? <ErrorBox error={error} retry={reload} /> : <Loading />;
  const used = new Set(data.items.map((b) => b.category_id));
  const free = categories.filter((c) => c.kind === "expense" && !used.has(c.id));
  const remaining = data.total_budget - data.total_spent;

  return (
    <div>
      <PageHeader title="Anggaran" subtitle={`Batas pengeluaran ${monthLabel(month)}`}>
        <MonthNav month={month} onChange={setMonth} />
        <Button variant="outline" onClick={copyPrev}>Salin dari bulan lalu</Button>
        <Button variant="default" disabled={!free.length} onClick={() => setEdit({ category_id: free[0].id, amount: 0 })}><Plus /> Tambah</Button>
      </PageHeader>

      <div className="mb-4 grid grid-cols-3 gap-3">
        <Card ><div className="text-xs muted">Total anggaran</div><div className="font-bold tabular-nums">{rupiah(data.total_budget)}</div></Card>
        <Card ><div className="text-xs muted">Terpakai</div><div className="font-bold tabular-nums">{rupiah(data.total_spent)}</div></Card>
        <Card ><div className="text-xs muted">{remaining >= 0 ? "Sisa" : "Lebih"}</div><div className={`font-bold tabular-nums ${remaining < 0 ? "text-red-600" : "text-emerald-600"}`}>{rupiah(Math.abs(remaining))}</div></Card>
      </div>
      {data.total_budget > 0 && <Card className="mb-4"><Progress value={data.total_spent} max={data.total_budget} /></Card>}

      {data.items.length === 0 ? (
        <Card ><Empty title="Belum ada anggaran bulan ini">Tambahkan batas pengeluaran per kategori, atau salin dari bulan lalu.</Empty></Card>
      ) : (
        <div className="grid gap-3 md:grid-cols-2">
          {data.items.map((b) => <BudgetCard key={b.id} b={b} onEdit={() => setEdit({ category_id: b.category_id, amount: b.amount })} />)}
        </div>
      )}
      {data.unbudgeted_spent > 0 && <p className="mt-4 text-sm muted">Pengeluaran di luar anggaran bulan ini: <b className="tabular-nums">{rupiah(data.unbudgeted_spent)}</b></p>}

      {edit && <BudgetModal period={month} init={edit} onClose={() => setEdit(null)} onSaved={(d) => { setData(d); toast("Anggaran disimpan"); }} />}
    </div>
  );
}

function BudgetCard({ b, onEdit }: { b: Budget; onEdit: () => void }) {
  const left = b.amount - b.spent, pct = Math.round((b.spent / b.amount) * 100);
  return (
    <Card >
      <div className="mb-2 flex items-center justify-between">
        <div className="font-medium">{b.category_icon} {b.category_name}</div>
        <Button variant="outline" size="sm" onClick={onEdit}>Ubah</Button>
      </div>
      <Progress value={b.spent} max={b.amount} />
      <div className="mt-2 flex justify-between text-sm">
        <span className="tabular-nums">{rupiah(b.spent)} <span className="muted">dari {rupiah(b.amount)}</span></span>
        <span className={`tabular-nums ${left < 0 ? "font-semibold text-red-600" : "muted"}`}>{pct}% · {left >= 0 ? `sisa ${rupiah(left)}` : `lebih ${rupiah(-left)}`}</span>
      </div>
    </Card>
  );
}

function BudgetModal({ period, init, onClose, onSaved }: { period: string; init: { category_id: number; amount: number }; onClose: () => void; onSaved: (d: Budgets) => void }) {
  const { categories } = useMaster();
  const [cat, setCat] = useState(init.category_id);
  const [amount, setAmount] = useState<number | "">(init.amount || "");
  const [err, setErr] = useState("");
  const [busy, setBusy] = useState(false);
  async function submit(e: FormEvent, remove = false) {
    e.preventDefault(); setErr(""); setBusy(true);
    try { onSaved(await api<Budgets>("/budgets", { method: "PUT", body: { period, category_id: cat, amount: remove ? 0 : amount || 0 } })); onClose(); }
    catch (e: any) { setErr(e.message); } finally { setBusy(false); }
  }
  return (
    <Modal title="Anggaran kategori" onClose={onClose}>
      <form onSubmit={(e) => submit(e)}>
        <ErrorText>{err}</ErrorText>
        <Field label="Kategori"><NativeSelect  value={cat} onChange={(e) => setCat(Number(e.target.value))} disabled={init.amount > 0}>{categories.filter((c) => c.kind === "expense").map((c) => <NativeSelectOption key={c.id} value={c.id}>{c.icon} {c.name}</NativeSelectOption>)}</NativeSelect></Field>
        <Field label={`Batas untuk ${monthLabel(period)}`}><MoneyInput value={amount} onChange={setAmount} autoFocus required /></Field>
        <div className="mt-4 flex justify-between">
          {init.amount > 0 ? <Button type="button" variant="ghost" className="text-red-600" onClick={(e) => submit(e as any, true)}>Hapus anggaran</Button> : <span />}
          <div className="flex gap-2"><Button type="button" variant="outline" onClick={onClose}>Batal</Button><Button variant="default" disabled={busy || !amount}>Simpan</Button></div>
        </div>
      </form>
    </Modal>
  );
}
