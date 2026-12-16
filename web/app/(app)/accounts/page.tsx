"use client";
import { FormEvent, useState } from "react";
import { api } from "@/lib/api";
import { Account } from "@/lib/types";
import { ACCOUNT_TYPES, COLORS, rupiah } from "@/lib/format";
import { ColorPicker, ConfirmModal, Empty, ErrorText, Field, Modal, MoneyInput, PageHeader, useToast } from "@/components/ui";
import { useMaster } from "@/components/master";

const TYPE_ICON: Record<string, string> = { cash: "💵", bank: "🏦", ewallet: "📱", credit: "💳", investment: "📈", other: "👛" };

export default function AccountsPage() {
  const { accounts, reload } = useMaster();
  const { toast } = useToast();
  const [edit, setEdit] = useState<Account | null | undefined>(undefined);
  const [del, setDel] = useState<Account | null>(null);
  const [showArchived, setShowArchived] = useState(false);

  const visible = accounts.filter((a) => showArchived || !a.archived);
  const total = accounts.reduce((s, a) => s + a.balance, 0);
  const archivedCount = accounts.filter((a) => a.archived).length;

  async function remove(a: Account) {
    try { await api(`/accounts/${a.id}`, { method: "DELETE" }); toast("Akun dihapus"); setDel(null); await reload(); }
    catch (e: any) { toast(e.message, "err"); setDel(null); }
  }
  async function toggleArchive(a: Account) {
    try {
      await api(`/accounts/${a.id}`, { method: "PUT", body: { name: a.name, type: a.type, initial_balance: a.initial_balance, color: a.color, archived: !a.archived } });
      await reload();
    } catch (e: any) { toast(e.message, "err"); }
  }

  return (
    <div>
      <PageHeader title="Akun" subtitle={`Total saldo ${rupiah(total)}`}>
        {archivedCount > 0 && <label className="flex items-center gap-2 text-sm"><input type="checkbox" checked={showArchived} onChange={(e) => setShowArchived(e.target.checked)} /> Tampilkan arsip ({archivedCount})</label>}
        <button className="btn btn-primary" onClick={() => setEdit(null)}>+ Tambah akun</button>
      </PageHeader>
      {visible.length === 0 ? <div className="card"><Empty icon="🏦" title="Belum ada akun" /></div> : (
        <div className="grid gap-3 sm:grid-cols-2 lg:grid-cols-3">
          {visible.map((a) => (
            <div key={a.id} className={`card relative overflow-hidden ${a.archived ? "opacity-60" : ""}`}>
              <div className="absolute inset-y-0 left-0 w-1.5" style={{ background: a.color }} />
              <div className="mb-3 flex items-start justify-between pl-2">
                <div className="min-w-0">
                  <div className="truncate font-semibold">{TYPE_ICON[a.type]} {a.name}</div>
                  <div className="text-xs muted">{ACCOUNT_TYPES[a.type]} · {a.tx_count} transaksi{a.archived ? " · diarsipkan" : ""}</div>
                </div>
              </div>
              <div className={`pl-2 text-xl font-bold tabular-nums ${a.balance < 0 ? "text-red-600 dark:text-red-400" : ""}`}>{rupiah(a.balance)}</div>
              <div className="mt-3 flex flex-wrap gap-1 pl-2">
                <button className="btn btn-sm" onClick={() => setEdit(a)}>Ubah</button>
                <button className="btn btn-sm" onClick={() => toggleArchive(a)}>{a.archived ? "Aktifkan" : "Arsipkan"}</button>
                <button className="btn btn-sm btn-ghost text-red-600" onClick={() => setDel(a)}>Hapus</button>
              </div>
            </div>
          ))}
        </div>
      )}
      {edit !== undefined && <AccountModal acc={edit} onClose={() => setEdit(undefined)} onSaved={reload} />}
      {del && <ConfirmModal title="Hapus akun?" message={<>Akun <b>{del.name}</b> akan dihapus. Akun yang sudah punya transaksi tidak bisa dihapus (arsipkan saja).</>} onConfirm={() => remove(del)} onClose={() => setDel(null)} />}
    </div>
  );
}

function AccountModal({ acc, onClose, onSaved }: { acc: Account | null; onClose: () => void; onSaved: () => Promise<void> }) {
  const { toast } = useToast();
  const [name, setName] = useState(acc?.name || "");
  const [type, setType] = useState(acc?.type || "bank");
  const [bal, setBal] = useState<number | "">(acc?.initial_balance ?? 0);
  const [color, setColor] = useState(acc?.color || COLORS[6]);
  const [err, setErr] = useState("");
  const [busy, setBusy] = useState(false);
  async function submit(e: FormEvent) {
    e.preventDefault(); setErr(""); setBusy(true);
    try {
      const body = { name, type, initial_balance: bal === "" ? 0 : bal, color, archived: acc?.archived || false };
      if (acc) await api(`/accounts/${acc.id}`, { method: "PUT", body }); else await api("/accounts", { body });
      toast("Akun disimpan"); await onSaved(); onClose();
    } catch (e: any) { setErr(e.message); } finally { setBusy(false); }
  }
  return (
    <Modal title={acc ? "Ubah akun" : "Tambah akun"} onClose={onClose}>
      <form onSubmit={submit}>
        <ErrorText>{err}</ErrorText>
        <Field label="Nama akun"><input className="input" value={name} onChange={(e) => setName(e.target.value)} required maxLength={60} placeholder="mis. BCA, GoPay" /></Field>
        <Field label="Jenis"><select className="input" value={type} onChange={(e) => setType(e.target.value)}>{Object.entries(ACCOUNT_TYPES).map(([k, v]) => <option key={k} value={k}>{v}</option>)}</select></Field>
        <Field label="Saldo awal" hint={type === "credit" ? "Untuk kartu kredit, isi negatif jika ada tagihan berjalan (mis. -500000)." : "Saldo sebelum transaksi pertama yang Anda catat."}>
          <MoneyInput value={bal} onChange={setBal} allowNegative />
        </Field>
        <Field label="Warna"><ColorPicker value={color} onChange={setColor} colors={COLORS} /></Field>
        <div className="mt-4 flex justify-end gap-2"><button type="button" className="btn" onClick={onClose}>Batal</button><button className="btn btn-primary" disabled={busy}>Simpan</button></div>
      </form>
    </Modal>
  );
}
