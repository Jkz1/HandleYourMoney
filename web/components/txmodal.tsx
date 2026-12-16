"use client";
import { FormEvent, useEffect, useMemo, useState } from "react";
import { api } from "@/lib/api";
import { Kind, Tx } from "@/lib/types";
import { todayStr, KIND_LABEL } from "@/lib/format";
import { ErrorText, Field, Modal, MoneyInput, useToast } from "./common";
import { useMaster } from "./master";
import { Button } from "@/components/ui/button";
import { Input } from "@/components/ui/input";
import { NativeSelect, NativeSelectOption } from "@/components/ui/native-select";

export function TxModal({ tx, onClose, onSaved }: { tx?: Tx | null; onClose: () => void; onSaved: () => void }) {
  const { accounts, categories, reload } = useMaster();
  const { toast } = useToast();
  const active = accounts.filter((a) => !a.archived || a.id === tx?.account_id || a.id === tx?.to_account_id);
  const [kind, setKind] = useState<Kind>(tx?.kind || "expense");
  const [amount, setAmount] = useState<number | "">(tx?.amount ?? "");
  const [date, setDate] = useState(tx?.date || todayStr());
  const [accountId, setAccountId] = useState<number>(tx?.account_id || 0);
  const [toId, setToId] = useState<number>(tx?.to_account_id || 0);
  const [categoryId, setCategoryId] = useState<number>(tx?.category_id || 0);
  const [note, setNote] = useState(tx?.note || "");
  const [tags, setTags] = useState((tx?.tags || []).join(", "));
  const [err, setErr] = useState("");
  const [busy, setBusy] = useState(false);

  useEffect(() => {
    if (!accountId && active.length) setAccountId(active[0].id);
    // eslint-disable-next-line react-hooks/exhaustive-deps
  }, [accounts]);

  const cats = useMemo(() => categories.filter((c) => c.kind === kind), [categories, kind]);
  useEffect(() => {
    if (categoryId && !cats.some((c) => c.id === categoryId)) setCategoryId(0);
  }, [cats, categoryId]);

  async function submit(e: FormEvent, again = false) {
    e.preventDefault();
    setErr("");
    if (!amount || amount <= 0) return setErr("Isi jumlah lebih dari 0");
    if (kind === "transfer" && (!toId || toId === accountId)) return setErr("Pilih akun tujuan yang berbeda");
    setBusy(true);
    try {
      const body = {
        kind, amount, date, account_id: accountId, note,
        to_account_id: kind === "transfer" ? toId : null,
        category_id: kind !== "transfer" && categoryId ? categoryId : null,
        tags: tags.split(/[,;]/).map((t) => t.trim()).filter(Boolean),
      };
      if (tx) await api(`/transactions/${tx.id}`, { method: "PUT", body });
      else await api("/transactions", { body });
      toast(tx ? "Transaksi diperbarui" : "Transaksi disimpan");
      reload().catch(() => {});
      onSaved();
      if (again) { setAmount(""); setNote(""); setTags(""); } else onClose();
    } catch (e: any) {
      setErr(e.message);
    } finally {
      setBusy(false);
    }
  }

  return (
    <Modal title={tx ? "Ubah transaksi" : "Tambah transaksi"} onClose={onClose}>
      <form onSubmit={(e) => submit(e)}>
        <div className="mb-4 grid grid-cols-3 gap-1 rounded-lg bg-slate-100 p-1 dark:bg-slate-800" role="tablist">
          {(["expense", "income", "transfer"] as Kind[]).map((k) => (
            <button type="button" key={k} role="tab" aria-selected={kind === k} onClick={() => setKind(k)}
              className={`rounded-md py-1.5 text-sm font-medium transition ${kind === k ? (k === "expense" ? "bg-red-600 text-white" : k === "income" ? "bg-emerald-600 text-white" : "bg-brand-600 text-white") : "muted"}`}>
              {KIND_LABEL[k]}
            </button>
          ))}
        </div>
        <ErrorText>{err}</ErrorText>
        <Field label="Jumlah"><MoneyInput value={amount} onChange={setAmount} autoFocus placeholder="0" /></Field>
        <div className="grid grid-cols-2 gap-3">
          <Field label="Tanggal"><Input type="date"  value={date} onChange={(e) => setDate(e.target.value)} required /></Field>
          <Field label={kind === "transfer" ? "Dari akun" : "Akun"}>
            <NativeSelect  value={accountId} onChange={(e) => setAccountId(Number(e.target.value))} required>
              {active.map((a) => <NativeSelectOption key={a.id} value={a.id}>{a.name}</NativeSelectOption>)}
            </NativeSelect>
          </Field>
        </div>
        {kind === "transfer" ? (
          <Field label="Ke akun">
            <NativeSelect  value={toId} onChange={(e) => setToId(Number(e.target.value))} required>
              <NativeSelectOption value={0}>Pilih akun tujuan</NativeSelectOption>
              {active.filter((a) => a.id !== accountId).map((a) => <NativeSelectOption key={a.id} value={a.id}>{a.name}</NativeSelectOption>)}
            </NativeSelect>
          </Field>
        ) : (
          <Field label="Kategori">
            <NativeSelect  value={categoryId} onChange={(e) => setCategoryId(Number(e.target.value))}>
              <NativeSelectOption value={0}>Tanpa kategori</NativeSelectOption>
              {cats.map((c) => <NativeSelectOption key={c.id} value={c.id}>{c.icon} {c.name}</NativeSelectOption>)}
            </NativeSelect>
          </Field>
        )}
        <Field label="Catatan"><Input  value={note} onChange={(e) => setNote(e.target.value)} maxLength={500} placeholder="Opsional" /></Field>
        <Field label="Tag" hint="Pisahkan dengan koma, mis. kantor, liburan"><Input  value={tags} onChange={(e) => setTags(e.target.value)} placeholder="Opsional" /></Field>
        <div className="mt-4 flex flex-wrap justify-end gap-2">
          <Button type="button" variant="outline" onClick={onClose}>Batal</Button>
          {!tx && <Button type="button" variant="outline" disabled={busy} onClick={(e) => submit(e as any, true)}>Simpan & tambah lagi</Button>}
          <Button variant="default" disabled={busy}>{busy ? "Menyimpan…" : "Simpan"}</Button>
        </div>
      </form>
    </Modal>
  );
}
