"use client";
import { FormEvent, useState } from "react";
import { api } from "@/lib/api";
import { useFetch } from "@/lib/hooks";
import { Entry, Goal } from "@/lib/types";
import { COLORS, daysUntil, EMOJIS, fmtDate, rupiah, todayStr } from "@/lib/format";
import { ColorPicker, ConfirmModal, Empty, EmojiPicker, ErrorBox, ErrorText, Field, Loading, Modal, MoneyInput, PageHeader, Progress, useToast } from "@/components/ui";

export default function GoalsPage() {
  const { data, error, reload } = useFetch<Goal[]>("/goals");
  const { toast } = useToast();
  const [edit, setEdit] = useState<Goal | null | undefined>(undefined);
  const [del, setDel] = useState<Goal | null>(null);
  const [dep, setDep] = useState<{ goal: Goal; withdraw: boolean } | null>(null);
  const [hist, setHist] = useState<Goal | null>(null);

  async function remove(g: Goal) {
    try { await api(`/goals/${g.id}`, { method: "DELETE" }); toast("Target dihapus"); setDel(null); reload(); } catch (e: any) { toast(e.message, "err"); }
  }
  if (!data) return error ? <ErrorBox error={error} retry={reload} /> : <Loading />;
  const saved = data.reduce((s, g) => s + g.saved, 0), target = data.reduce((s, g) => s + g.target_amount, 0);

  return (
    <div>
      <PageHeader title="Target tabungan" subtitle={data.length ? `Terkumpul ${rupiah(saved)} dari ${rupiah(target)}` : "Dana darurat, liburan, gadget, dan impian lain"}>
        <button className="btn btn-primary" onClick={() => setEdit(null)}>+ Target baru</button>
      </PageHeader>
      {data.length === 0 ? <div className="card"><Empty icon="🐖" title="Belum ada target">Buat target pertama dan catat setoran secara berkala.</Empty></div> : (
        <div className="grid gap-4 md:grid-cols-2">
          {data.map((g) => {
            const pct = Math.min(100, Math.round((g.saved / g.target_amount) * 100)), left = g.target_amount - g.saved;
            const days = g.deadline ? daysUntil(g.deadline) : null;
            const monthsLeft = days !== null && days > 0 ? Math.max(1, Math.ceil(days / 30)) : null;
            return (
              <div key={g.id} className="card">
                <div className="mb-2 flex items-start justify-between gap-2">
                  <div className="min-w-0"><div className="truncate text-lg font-semibold">{g.icon} {g.name}</div>{g.note && <div className="truncate text-xs muted">{g.note}</div>}</div>
                  <div className="text-2xl font-bold tabular-nums" style={{ color: g.color }}>{pct}%</div>
                </div>
                <Progress value={g.saved} max={g.target_amount} color={g.color} warn={false} />
                <div className="mt-2 flex justify-between text-sm"><span className="tabular-nums">{rupiah(g.saved)}</span><span className="tabular-nums muted">{rupiah(g.target_amount)}</span></div>
                <div className="mt-1 text-xs muted">
                  {left <= 0 ? "🎉 Target tercapai!" : <>Kurang {rupiah(left)}{g.deadline && ` · tenggat ${fmtDate(g.deadline)}${days !== null && days < 0 ? " (lewat)" : ""}`}{monthsLeft && ` · ± ${rupiah(Math.ceil(left / monthsLeft))}/bulan`}</>}
                </div>
                <div className="mt-3 flex flex-wrap gap-1">
                  <button className="btn btn-sm btn-primary" onClick={() => setDep({ goal: g, withdraw: false })}>+ Setor</button>
                  <button className="btn btn-sm" disabled={g.saved <= 0} onClick={() => setDep({ goal: g, withdraw: true })}>Tarik</button>
                  <button className="btn btn-sm" onClick={() => setHist(g)}>Riwayat</button>
                  <button className="btn btn-sm" onClick={() => setEdit(g)}>Ubah</button>
                  <button className="btn btn-sm btn-ghost text-red-600" onClick={() => setDel(g)}>Hapus</button>
                </div>
              </div>
            );
          })}
        </div>
      )}
      {edit !== undefined && <GoalModal goal={edit} onClose={() => setEdit(undefined)} onSaved={reload} />}
      {dep && <DepositModal goal={dep.goal} withdraw={dep.withdraw} onClose={() => setDep(null)} onSaved={reload} />}
      {hist && <HistoryModal goal={hist} onClose={() => setHist(null)} onChanged={reload} />}
      {del && <ConfirmModal title="Hapus target?" message={<>Target <b>{del.name}</b> beserta riwayat setorannya akan dihapus.</>} onConfirm={() => remove(del)} onClose={() => setDel(null)} />}
    </div>
  );
}

function GoalModal({ goal, onClose, onSaved }: { goal: Goal | null; onClose: () => void; onSaved: () => void }) {
  const { toast } = useToast();
  const [name, setName] = useState(goal?.name || "");
  const [target, setTarget] = useState<number | "">(goal?.target_amount ?? "");
  const [deadline, setDeadline] = useState(goal?.deadline || "");
  const [icon, setIcon] = useState(goal?.icon || "🎯");
  const [color, setColor] = useState(goal?.color || COLORS[4]);
  const [note, setNote] = useState(goal?.note || "");
  const [err, setErr] = useState(""); const [busy, setBusy] = useState(false);
  async function submit(e: FormEvent) {
    e.preventDefault(); setErr(""); setBusy(true);
    try {
      const body = { name, target_amount: target, deadline: deadline || null, icon, color, note };
      if (goal) await api(`/goals/${goal.id}`, { method: "PUT", body }); else await api("/goals", { body });
      toast("Target disimpan"); onSaved(); onClose();
    } catch (e: any) { setErr(e.message); } finally { setBusy(false); }
  }
  return (
    <Modal title={goal ? "Ubah target" : "Target baru"} onClose={onClose}>
      <form onSubmit={submit}>
        <ErrorText>{err}</ErrorText>
        <Field label="Nama target"><input className="input" value={name} onChange={(e) => setName(e.target.value)} required maxLength={80} placeholder="mis. Dana darurat" /></Field>
        <Field label="Jumlah target"><MoneyInput value={target} onChange={setTarget} required /></Field>
        <Field label="Tenggat (opsional)"><input type="date" className="input" value={deadline} onChange={(e) => setDeadline(e.target.value)} /></Field>
        <Field label="Catatan"><input className="input" value={note} onChange={(e) => setNote(e.target.value)} maxLength={500} /></Field>
        <Field label="Ikon"><EmojiPicker value={icon} onChange={setIcon} emojis={EMOJIS} /></Field>
        <Field label="Warna"><ColorPicker value={color} onChange={setColor} colors={COLORS} /></Field>
        <div className="mt-4 flex justify-end gap-2"><button type="button" className="btn" onClick={onClose}>Batal</button><button className="btn btn-primary" disabled={busy}>Simpan</button></div>
      </form>
    </Modal>
  );
}

function DepositModal({ goal, withdraw, onClose, onSaved }: { goal: Goal; withdraw: boolean; onClose: () => void; onSaved: () => void }) {
  const { toast } = useToast();
  const [amount, setAmount] = useState<number | "">("");
  const [date, setDate] = useState(todayStr());
  const [note, setNote] = useState("");
  const [err, setErr] = useState(""); const [busy, setBusy] = useState(false);
  async function submit(e: FormEvent) {
    e.preventDefault(); setErr(""); setBusy(true);
    try {
      await api(`/goals/${goal.id}/contributions`, { body: { amount: withdraw ? -Number(amount) : Number(amount), date, note } });
      toast(withdraw ? "Penarikan dicatat" : "Setoran dicatat"); onSaved(); onClose();
    } catch (e: any) { setErr(e.message); } finally { setBusy(false); }
  }
  return (
    <Modal title={`${withdraw ? "Tarik dari" : "Setor ke"} ${goal.name}`} onClose={onClose}>
      <form onSubmit={submit}>
        <ErrorText>{err}</ErrorText>
        <Field label="Jumlah" hint={withdraw ? `Saldo target: ${rupiah(goal.saved)}` : `Kurang ${rupiah(Math.max(0, goal.target_amount - goal.saved))}`}><MoneyInput value={amount} onChange={setAmount} required autoFocus /></Field>
        <Field label="Tanggal"><input type="date" className="input" value={date} onChange={(e) => setDate(e.target.value)} required /></Field>
        <Field label="Catatan"><input className="input" value={note} onChange={(e) => setNote(e.target.value)} maxLength={300} /></Field>
        <p className="text-xs muted">Setoran target dicatat terpisah dari saldo akun. Jika uangnya dipindahkan dari akun tertentu, catat juga sebagai transfer.</p>
        <div className="mt-4 flex justify-end gap-2"><button type="button" className="btn" onClick={onClose}>Batal</button><button className="btn btn-primary" disabled={busy || !amount}>Simpan</button></div>
      </form>
    </Modal>
  );
}

function HistoryModal({ goal, onClose, onChanged }: { goal: Goal; onClose: () => void; onChanged: () => void }) {
  const { data, reload } = useFetch<Entry[]>(`/goals/${goal.id}/contributions`);
  const { toast } = useToast();
  async function remove(id: number) {
    try { await api(`/contributions/${id}`, { method: "DELETE" }); reload(); onChanged(); } catch (e: any) { toast(e.message, "err"); }
  }
  return (
    <Modal title={`Riwayat: ${goal.name}`} onClose={onClose}>
      {!data ? <Loading /> : data.length === 0 ? <Empty title="Belum ada setoran" /> : (
        <ul className="divide-y divide-slate-100 dark:divide-slate-800">
          {data.map((e) => (
            <li key={e.id} className="flex items-center gap-3 py-2 text-sm">
              <div className="flex-1"><div>{fmtDate(e.date)}</div>{e.note && <div className="text-xs muted">{e.note}</div>}</div>
              <span className={`tabular-nums ${e.amount < 0 ? "text-red-600" : "text-emerald-600"}`}>{e.amount < 0 ? "−" : "+"}{rupiah(Math.abs(e.amount))}</span>
              <button className="btn btn-ghost btn-sm" onClick={() => remove(e.id)} aria-label="Hapus">🗑️</button>
            </li>
          ))}
        </ul>
      )}
    </Modal>
  );
}
