"use client";
import { FormEvent, useState } from "react";
import { api } from "@/lib/api";
import { Account } from "@/lib/types";
import { ACCOUNT_TYPES, COLORS, rupiah } from "@/lib/format";
import { ColorPicker, ConfirmModal, Empty, ErrorText, Field, Modal, MoneyInput, PageHeader, useToast } from "@/components/common";
import { useMaster } from "@/components/master";
import { Button } from "@/components/ui/button";
import { Input } from "@/components/ui/input";
import { Card } from "@/components/ui/card";
import { NativeSelect, NativeSelectOption } from "@/components/ui/native-select";
import { Banknote, CreditCard, Landmark, Plus, Smartphone, TrendingUp, Wallet, type LucideIcon } from "lucide-react";
import { Checkbox } from "@/components/ui/checkbox";

const TYPE_ICON: Record<string, LucideIcon> = { cash: Banknote, bank: Landmark, ewallet: Smartphone, credit: CreditCard, investment: TrendingUp, other: Wallet };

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
        {archivedCount > 0 && <label className="flex items-center gap-2 text-sm"><Checkbox checked={showArchived} onCheckedChange={(v) => setShowArchived(v === true)} /> Tampilkan arsip ({archivedCount})</label>}
        <Button variant="default" onClick={() => setEdit(null)}><Plus /> Tambah akun</Button>
      </PageHeader>
      {visible.length === 0 ? <Card ><Empty title="Belum ada akun" /></Card> : (
        <div className="grid gap-3 sm:grid-cols-2 lg:grid-cols-3">
          {visible.map((a) => (
            <Card key={a.id} className={`relative overflow-hidden ${a.archived ? "opacity-60" : ""}`}>
              <div className="absolute inset-y-0 left-0 w-1.5" style={{ background: a.color }} />
              <div className="mb-3 flex items-start justify-between pl-2">
                <div className="min-w-0">
                  <div className="flex items-center gap-2 truncate font-semibold">{(() => { const I = TYPE_ICON[a.type] ?? Wallet; return <I className="size-4 shrink-0 text-muted-foreground" aria-hidden />; })()}<span className="truncate">{a.name}</span></div>
                  <div className="text-xs muted">{ACCOUNT_TYPES[a.type]} · {a.tx_count} transaksi{a.archived ? " · diarsipkan" : ""}</div>
                </div>
              </div>
              <div className={`pl-2 text-xl font-bold tabular-nums ${a.balance < 0 ? "text-red-600 dark:text-red-400" : ""}`}>{rupiah(a.balance)}</div>
              <div className="mt-3 flex flex-wrap gap-1 pl-2">
                <Button variant="outline" size="sm" onClick={() => setEdit(a)}>Ubah</Button>
                <Button variant="outline" size="sm" onClick={() => toggleArchive(a)}>{a.archived ? "Aktifkan" : "Arsipkan"}</Button>
                <Button variant="ghost" size="sm" className="text-red-600" onClick={() => setDel(a)}>Hapus</Button>
              </div>
            </Card>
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
        <Field label="Nama akun"><Input  value={name} onChange={(e) => setName(e.target.value)} required maxLength={60} placeholder="mis. BCA, GoPay" /></Field>
        <Field label="Jenis"><NativeSelect  value={type} onChange={(e) => setType(e.target.value)}>{Object.entries(ACCOUNT_TYPES).map(([k, v]) => <NativeSelectOption key={k} value={k}>{v}</NativeSelectOption>)}</NativeSelect></Field>
        <Field label="Saldo awal" hint={type === "credit" ? "Untuk kartu kredit, isi negatif jika ada tagihan berjalan (mis. -500000)." : "Saldo sebelum transaksi pertama yang Anda catat."}>
          <MoneyInput value={bal} onChange={setBal} allowNegative />
        </Field>
        <Field label="Warna"><ColorPicker value={color} onChange={setColor} colors={COLORS} /></Field>
        <div className="mt-4 flex flex-wrap justify-end gap-2"><Button type="button" variant="outline" onClick={onClose}>Batal</Button><Button variant="default" disabled={busy}>Simpan</Button></div>
      </form>
    </Modal>
  );
}
