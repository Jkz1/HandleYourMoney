"use client";
import { FormEvent, useState } from "react";
import { api } from "@/lib/api";
import { useFetch } from "@/lib/hooks";
import { Debt, Entry } from "@/lib/types";
import { daysUntil, fmtDate, relativeDay, rupiah, todayStr } from "@/lib/format";
import { ConfirmModal, Empty, ErrorBox, ErrorText, Field, Loading, Modal, MoneyInput, PageHeader, Progress, useToast } from "@/components/common";
import { Button } from "@/components/ui/button";
import { Input } from "@/components/ui/input";
import { Card } from "@/components/ui/card";
import { Checkbox } from "@/components/ui/checkbox";
import { Check, Plus, Trash2 } from "lucide-react";

export default function DebtsPage() {
  const { data, error, reload } = useFetch<Debt[]>("/debts");
  const { toast } = useToast();
  const [tab, setTab] = useState<"debt" | "receivable">("debt");
  const [showDone, setShowDone] = useState(false);
  const [edit, setEdit] = useState<Debt | null | undefined>(undefined);
  const [del, setDel] = useState<Debt | null>(null);
  const [pay, setPay] = useState<Debt | null>(null);
  const [hist, setHist] = useState<Debt | null>(null);

  async function remove(d: Debt) {
    try { await api(`/debts/${d.id}`, { method: "DELETE" }); toast("Dihapus"); setDel(null); reload(); } catch (e: any) { toast(e.message, "err"); }
  }
  if (!data) return error ? <ErrorBox error={error} retry={reload} /> : <Loading />;
  const sum = (k: string) => data.filter((d) => d.kind === k).reduce((s, d) => s + (d.principal - d.paid), 0);
  const list = data.filter((d) => d.kind === tab && (showDone || d.paid < d.principal));
  const doneCount = data.filter((d) => d.kind === tab && d.paid >= d.principal).length;

  return (
    <div>
      <PageHeader title="Utang & Piutang" subtitle="Catat pinjaman dan cicilan yang belum lunas">
        <Button variant="default" onClick={() => setEdit(null)}><Plus /> Tambah</Button>
      </PageHeader>
      <div className="mb-4 grid grid-cols-2 gap-3">
        <button onClick={() => setTab("debt")} aria-pressed={tab === "debt"} className={`min-w-0 rounded-md border bg-card p-4 text-left ${tab === "debt" ? "ring-2 ring-ring" : ""}`}><div className="text-xs muted">Utang saya</div><div className="text-xl font-bold tabular-nums text-red-600 dark:text-red-400">{rupiah(sum("debt"))}</div></button>
        <button onClick={() => setTab("receivable")} aria-pressed={tab === "receivable"} className={`min-w-0 rounded-md border bg-card p-4 text-left ${tab === "receivable" ? "ring-2 ring-ring" : ""}`}><div className="text-xs muted">Piutang (uang saya di orang lain)</div><div className="text-xl font-bold tabular-nums text-emerald-600 dark:text-emerald-400">{rupiah(sum("receivable"))}</div></button>
      </div>
      {doneCount > 0 && <label className="mb-3 flex items-center gap-2 text-sm"><Checkbox checked={showDone} onCheckedChange={(v) => setShowDone(v === true)} /> Tampilkan yang sudah lunas ({doneCount})</label>}
      {list.length === 0 ? <Card ><Empty title={tab === "debt" ? "Tidak ada utang aktif" : "Tidak ada piutang aktif"} /></Card> : (
        <div className="grid gap-4 md:grid-cols-2">
          {list.map((d) => {
            const rem = d.principal - d.paid, done = rem <= 0;
            const days = d.due_date ? daysUntil(d.due_date) : null;
            return (
              <Card key={d.id} className={done ? "opacity-70" : ""}>
                <div className="mb-2 flex items-start justify-between gap-2">
                  <div className="min-w-0"><div className="truncate font-semibold">{d.person}</div>{d.note && <div className="truncate text-xs muted">{d.note}</div>}</div>
                  <div className="text-right"><div className="text-lg font-bold tabular-nums">{done ? <span className="inline-flex items-center gap-1"><Check className="size-4" aria-hidden />Lunas</span> : rupiah(rem)}</div>{!done && <div className="text-xs muted">sisa dari {rupiah(d.principal)}</div>}</div>
                </div>
                <Progress value={d.paid} max={d.principal} warn={false} color={tab === "debt" ? "var(--chart-expense)" : "var(--chart-income)"} />
                <div className="mt-2 text-xs muted">
                  Dibuat {fmtDate(d.date)}
                  {d.due_date && !done && <span className={days! < 0 ? "font-semibold text-red-600" : days! <= 7 ? "text-amber-600" : ""}> · jatuh tempo {fmtDate(d.due_date)} ({relativeDay(d.due_date)})</span>}
                </div>
                <div className="mt-3 flex flex-wrap gap-1">
                  {!done && <Button variant="default" size="sm" onClick={() => setPay(d)}>{tab === "debt" ? "Bayar" : "Terima pembayaran"}</Button>}
                  <Button variant="outline" size="sm" onClick={() => setHist(d)}>Riwayat</Button>
                  <Button variant="outline" size="sm" onClick={() => setEdit(d)}>Ubah</Button>
                  <Button variant="ghost" size="sm" className="text-red-600" onClick={() => setDel(d)}>Hapus</Button>
                </div>
              </Card>
            );
          })}
        </div>
      )}
      {edit !== undefined && <DebtModal debt={edit} defKind={tab} onClose={() => setEdit(undefined)} onSaved={reload} />}
      {pay && <PayModal debt={pay} onClose={() => setPay(null)} onSaved={reload} />}
      {hist && <HistModal debt={hist} onClose={() => setHist(null)} onChanged={reload} />}
      {del && <ConfirmModal title="Hapus catatan?" message={<>Catatan <b>{del.person}</b> beserta riwayat pembayarannya akan dihapus.</>} onConfirm={() => remove(del)} onClose={() => setDel(null)} />}
    </div>
  );
}

function DebtModal({ debt, defKind, onClose, onSaved }: { debt: Debt | null; defKind: "debt" | "receivable"; onClose: () => void; onSaved: () => void }) {
  const { toast } = useToast();
  const [kind, setKind] = useState(debt?.kind || defKind);
  const [person, setPerson] = useState(debt?.person || "");
  const [principal, setPrincipal] = useState<number | "">(debt?.principal ?? "");
  const [date, setDate] = useState(debt?.date || todayStr());
  const [due, setDue] = useState(debt?.due_date || "");
  const [note, setNote] = useState(debt?.note || "");
  const [err, setErr] = useState(""); const [busy, setBusy] = useState(false);
  async function submit(e: FormEvent) {
    e.preventDefault(); setErr(""); setBusy(true);
    try {
      const body = { kind, person, principal, date, due_date: due || null, note };
      if (debt) await api(`/debts/${debt.id}`, { method: "PUT", body }); else await api("/debts", { body });
      toast("Disimpan"); onSaved(); onClose();
    } catch (e: any) { setErr(e.message); } finally { setBusy(false); }
  }
  return (
    <Modal title={debt ? "Ubah catatan" : "Tambah utang / piutang"} onClose={onClose}>
      <form onSubmit={submit}>
        <ErrorText>{err}</ErrorText>
        <div className="mb-3 grid grid-cols-2 gap-1 rounded-lg bg-slate-100 p-1 dark:bg-slate-800">
          <button type="button" onClick={() => setKind("debt")} className={`rounded-md py-1.5 text-sm font-medium ${kind === "debt" ? "bg-red-600 text-white" : "muted"}`}>Saya berutang</button>
          <button type="button" onClick={() => setKind("receivable")} className={`rounded-md py-1.5 text-sm font-medium ${kind === "receivable" ? "bg-emerald-600 text-white" : "muted"}`}>Orang berutang ke saya</button>
        </div>
        <Field label={kind === "debt" ? "Kepada siapa" : "Siapa yang berutang"}><Input  value={person} onChange={(e) => setPerson(e.target.value)} required maxLength={80} autoFocus /></Field>
        <Field label="Jumlah pokok"><MoneyInput value={principal} onChange={setPrincipal} required /></Field>
        <div className="grid grid-cols-2 gap-3">
          <Field label="Tanggal"><Input type="date"  value={date} onChange={(e) => setDate(e.target.value)} required /></Field>
          <Field label="Jatuh tempo"><Input type="date"  value={due} onChange={(e) => setDue(e.target.value)} min={date} /></Field>
        </div>
        <Field label="Catatan"><Input  value={note} onChange={(e) => setNote(e.target.value)} maxLength={500} /></Field>
        <div className="mt-4 flex flex-wrap justify-end gap-2"><Button type="button" variant="outline" onClick={onClose}>Batal</Button><Button variant="default" disabled={busy}>Simpan</Button></div>
      </form>
    </Modal>
  );
}

function PayModal({ debt, onClose, onSaved }: { debt: Debt; onClose: () => void; onSaved: () => void }) {
  const { toast } = useToast();
  const rem = debt.principal - debt.paid;
  const [amount, setAmount] = useState<number | "">(rem);
  const [date, setDate] = useState(todayStr());
  const [note, setNote] = useState("");
  const [err, setErr] = useState(""); const [busy, setBusy] = useState(false);
  async function submit(e: FormEvent) {
    e.preventDefault(); setErr(""); setBusy(true);
    try { await api(`/debts/${debt.id}/payments`, { body: { amount, date, note } }); toast("Pembayaran dicatat"); onSaved(); onClose(); }
    catch (e: any) { setErr(e.message); } finally { setBusy(false); }
  }
  return (
    <Modal title={`Pembayaran: ${debt.person}`} onClose={onClose}>
      <form onSubmit={submit}>
        <ErrorText>{err}</ErrorText>
        <Field label="Jumlah" hint={`Sisa ${rupiah(rem)}`}><MoneyInput value={amount} onChange={setAmount} required autoFocus /></Field>
        <Field label="Tanggal"><Input type="date"  value={date} onChange={(e) => setDate(e.target.value)} required /></Field>
        <Field label="Catatan"><Input  value={note} onChange={(e) => setNote(e.target.value)} maxLength={300} /></Field>
        <p className="text-xs muted">Pembayaran dicatat terpisah dari saldo akun. Catat juga transaksi pengeluaran/pemasukannya bila perlu.</p>
        <div className="mt-4 flex flex-wrap justify-end gap-2"><Button type="button" variant="outline" onClick={onClose}>Batal</Button><Button variant="default" disabled={busy || !amount}>Simpan</Button></div>
      </form>
    </Modal>
  );
}

function HistModal({ debt, onClose, onChanged }: { debt: Debt; onClose: () => void; onChanged: () => void }) {
  const { data, reload } = useFetch<Entry[]>(`/debts/${debt.id}/payments`);
  const { toast } = useToast();
  async function remove(id: number) {
    try { await api(`/payments/${id}`, { method: "DELETE" }); reload(); onChanged(); } catch (e: any) { toast(e.message, "err"); }
  }
  return (
    <Modal title={`Riwayat: ${debt.person}`} onClose={onClose}>
      {!data ? <Loading /> : data.length === 0 ? <Empty title="Belum ada pembayaran" /> : (
        <ul className="divide-y divide-slate-100 dark:divide-slate-800">
          {data.map((e) => (
            <li key={e.id} className="flex items-center gap-3 py-2 text-sm">
              <div className="flex-1"><div>{fmtDate(e.date)}</div>{e.note && <div className="text-xs muted">{e.note}</div>}</div>
              <span className="tabular-nums">{rupiah(e.amount)}</span>
              <Button variant="ghost" size="icon-sm" onClick={() => remove(e.id)} aria-label="Hapus"><Trash2 /></Button>
            </li>
          ))}
        </ul>
      )}
    </Modal>
  );
}
