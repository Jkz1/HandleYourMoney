"use client";
import { FormEvent, useMemo, useState } from "react";
import { api } from "@/lib/api";
import { useFetch } from "@/lib/hooks";
import { Kind, Recurring } from "@/lib/types";
import { fmtDate, FREQ, KIND_LABEL, relativeDay, rupiah, todayStr } from "@/lib/format";
import { Amount, ConfirmModal, Empty, ErrorBox, ErrorText, Field, Loading, Modal, MoneyInput, PageHeader, useToast } from "@/components/common";
import { useMaster } from "@/components/master";
import { Button } from "@/components/ui/button";
import { Input } from "@/components/ui/input";
import { Card } from "@/components/ui/card";
import { NativeSelect, NativeSelectOption } from "@/components/ui/native-select";
import { Checkbox } from "@/components/ui/checkbox";
import { ArrowLeftRight, Plus, Repeat } from "lucide-react";

export default function RecurringPage() {
  const { data, error, reload } = useFetch<Recurring[]>("/recurring");
  const { toast } = useToast();
  const [edit, setEdit] = useState<Recurring | null | undefined>(undefined);
  const [del, setDel] = useState<Recurring | null>(null);
  const today = todayStr();

  async function act(r: Recurring, what: "post" | "skip") {
    try { await api(`/recurring/${r.id}/${what}`, { method: "POST" }); toast(what === "post" ? "Transaksi diposting" : "Jadwal dilewati"); reload(); }
    catch (e: any) { toast(e.message, "err"); }
  }
  async function toggle(r: Recurring) {
    try { await api(`/recurring/${r.id}`, { method: "PUT", body: toBody(r, { active: !r.active }) }); reload(); }
    catch (e: any) { toast(e.message, "err"); }
  }
  async function remove(r: Recurring) {
    try { await api(`/recurring/${r.id}`, { method: "DELETE" }); toast("Jadwal dihapus"); setDel(null); reload(); }
    catch (e: any) { toast(e.message, "err"); }
  }
  if (!data) return error ? <ErrorBox error={error} retry={reload} /> : <Loading />;
  const monthly = data.filter((r) => r.active && r.kind === "expense").reduce((s, r) => s + perMonth(r), 0);

  return (
    <div>
      <PageHeader title="Transaksi berulang" subtitle={data.length ? `Estimasi pengeluaran rutin ± ${rupiah(Math.round(monthly))}/bulan` : "Tagihan, cicilan, langganan, dan gaji otomatis"}>
        <Button variant="default" onClick={() => setEdit(null)}><Plus /> Tambah jadwal</Button>
      </PageHeader>
      {data.length === 0 ? <Card ><Empty title="Belum ada jadwal">Contoh: tagihan listrik tiap tanggal 5, langganan streaming, gaji bulanan.</Empty></Card> : (
        <div className="space-y-3">
          {data.map((r) => {
            const due = r.active && r.next_date <= today;
            return (
              <Card key={r.id} className={`flex flex-wrap items-center gap-3 ${!r.active ? "opacity-60" : ""}`}>
                {r.category_icon ? <span className="text-2xl" aria-hidden>{r.category_icon}</span> : r.kind === "transfer" ? <ArrowLeftRight className="size-6 text-muted-foreground" aria-hidden /> : <Repeat className="size-6 text-muted-foreground" aria-hidden />}
                <div className="min-w-0 flex-1">
                  <div className="truncate font-medium">{r.note || r.category_name || KIND_LABEL[r.kind]}</div>
                  <div className="text-xs muted">
                    {r.account_name} · tiap {r.interval_n > 1 ? r.interval_n + " " : ""}{FREQ[r.frequency]} · {r.auto_post ? "otomatis" : "perlu konfirmasi"}
                    {r.end_date ? ` · sampai ${fmtDate(r.end_date)}` : ""}
                  </div>
                  <div className={`text-xs ${due ? "font-semibold text-red-600" : "muted"}`}>
                    {r.active ? `Berikutnya: ${fmtDate(r.next_date)} (${relativeDay(r.next_date, today)})` : "Nonaktif / selesai"}
                  </div>
                </div>
                <Amount value={r.amount} kind={r.kind} className="font-semibold" />
                <div className="flex flex-wrap gap-1">
                  {due && !r.auto_post && <><Button variant="default" size="sm" onClick={() => act(r, "post")}>Posting</Button><Button variant="outline" size="sm" onClick={() => act(r, "skip")}>Lewati</Button></>}
                  {r.active && r.auto_post && !due && <Button variant="outline" size="sm" onClick={() => act(r, "skip")} title="Lewati kejadian berikutnya">Lewati berikutnya</Button>}
                  <Button variant="outline" size="sm" onClick={() => setEdit(r)}>Ubah</Button>
                  <Button variant="outline" size="sm" onClick={() => toggle(r)}>{r.active ? "Jeda" : "Aktifkan"}</Button>
                  <Button variant="ghost" size="sm" className="text-red-600" onClick={() => setDel(r)}>Hapus</Button>
                </div>
              </Card>
            );
          })}
        </div>
      )}
      {edit !== undefined && <RecModal rec={edit} onClose={() => setEdit(undefined)} onSaved={reload} />}
      {del && <ConfirmModal title="Hapus jadwal?" message="Transaksi yang sudah terposting tetap ada; hanya jadwalnya yang dihapus." onConfirm={() => remove(del)} onClose={() => setDel(null)} />}
    </div>
  );
}

function perMonth(r: Recurring) {
  const n = r.interval_n || 1;
  return r.frequency === "daily" ? (r.amount * 30) / n : r.frequency === "weekly" ? (r.amount * 4.345) / n : r.frequency === "monthly" ? r.amount / n : r.amount / (12 * n);
}
function toBody(r: Recurring, over: Partial<Recurring> = {}) {
  const x = { ...r, ...over };
  return { kind: x.kind, amount: x.amount, account_id: x.account_id, to_account_id: x.to_account_id, category_id: x.category_id, note: x.note, frequency: x.frequency, interval_n: x.interval_n, start_date: x.start_date, end_date: x.end_date, auto_post: x.auto_post, active: x.active };
}

function RecModal({ rec, onClose, onSaved }: { rec: Recurring | null; onClose: () => void; onSaved: () => void }) {
  const { accounts, categories } = useMaster();
  const { toast } = useToast();
  const [kind, setKind] = useState<Kind>(rec?.kind || "expense");
  const [amount, setAmount] = useState<number | "">(rec?.amount ?? "");
  const [accountId, setAccountId] = useState(rec?.account_id || accounts.find((a) => !a.archived)?.id || 0);
  const [toId, setToId] = useState(rec?.to_account_id || 0);
  const [catId, setCatId] = useState(rec?.category_id || 0);
  const [note, setNote] = useState(rec?.note || "");
  const [freq, setFreq] = useState(rec?.frequency || "monthly");
  const [interval, setIntervalN] = useState(rec?.interval_n || 1);
  const [start, setStart] = useState(rec?.start_date || todayStr());
  const [end, setEnd] = useState(rec?.end_date || "");
  const [auto, setAuto] = useState(rec?.auto_post ?? true);
  const [err, setErr] = useState("");
  const [busy, setBusy] = useState(false);
  const cats = useMemo(() => categories.filter((c) => c.kind === kind), [categories, kind]);

  async function submit(e: FormEvent) {
    e.preventDefault(); setErr(""); setBusy(true);
    try {
      const body = { kind, amount, account_id: accountId, to_account_id: kind === "transfer" ? toId : null, category_id: kind !== "transfer" && catId ? catId : null, note, frequency: freq, interval_n: interval, start_date: start, end_date: end || null, auto_post: auto, active: rec?.active ?? true };
      if (rec) await api(`/recurring/${rec.id}`, { method: "PUT", body }); else await api("/recurring", { body });
      toast("Jadwal disimpan"); onSaved(); onClose();
    } catch (e: any) { setErr(e.message); } finally { setBusy(false); }
  }
  return (
    <Modal title={rec ? "Ubah jadwal" : "Tambah jadwal"} onClose={onClose}>
      <form onSubmit={submit}>
        <ErrorText>{err}</ErrorText>
        <div className="mb-3 grid grid-cols-3 gap-1 rounded-lg bg-slate-100 p-1 dark:bg-slate-800">
          {(["expense", "income", "transfer"] as Kind[]).map((k) => <button type="button" key={k} onClick={() => { setKind(k); setCatId(0); }} className={`rounded-md py-1.5 text-sm font-medium ${kind === k ? "bg-brand-600 text-white" : "muted"}`}>{KIND_LABEL[k]}</button>)}
        </div>
        <Field label="Jumlah"><MoneyInput value={amount} onChange={setAmount} required autoFocus /></Field>
        <Field label="Keterangan"><Input  value={note} onChange={(e) => setNote(e.target.value)} placeholder="mis. Listrik PLN, Netflix, Gaji" maxLength={500} /></Field>
        <div className="grid grid-cols-2 gap-3">
          <Field label={kind === "transfer" ? "Dari akun" : "Akun"}><NativeSelect  value={accountId} onChange={(e) => setAccountId(Number(e.target.value))}>{accounts.filter((a) => !a.archived || a.id === accountId).map((a) => <NativeSelectOption key={a.id} value={a.id}>{a.name}</NativeSelectOption>)}</NativeSelect></Field>
          {kind === "transfer" ? (
            <Field label="Ke akun"><NativeSelect  value={toId} onChange={(e) => setToId(Number(e.target.value))} required><NativeSelectOption value={0}>Pilih akun tujuan</NativeSelectOption>{accounts.filter((a) => !a.archived && a.id !== accountId).map((a) => <NativeSelectOption key={a.id} value={a.id}>{a.name}</NativeSelectOption>)}</NativeSelect></Field>
          ) : (
            <Field label="Kategori"><NativeSelect  value={catId} onChange={(e) => setCatId(Number(e.target.value))}><NativeSelectOption value={0}>Tanpa kategori</NativeSelectOption>{cats.map((c) => <NativeSelectOption key={c.id} value={c.id}>{c.icon} {c.name}</NativeSelectOption>)}</NativeSelect></Field>
          )}
        </div>
        <div className="grid grid-cols-2 gap-3">
          <Field label="Ulangi setiap"><Input type="number" min={1} max={365}  value={interval} onChange={(e) => setIntervalN(Math.max(1, Number(e.target.value) || 1))} /></Field>
          <Field label="Satuan"><NativeSelect  value={freq} onChange={(e) => setFreq(e.target.value as any)}><NativeSelectOption value="daily">Hari</NativeSelectOption><NativeSelectOption value="weekly">Minggu</NativeSelectOption><NativeSelectOption value="monthly">Bulan</NativeSelectOption><NativeSelectOption value="yearly">Tahun</NativeSelectOption></NativeSelect></Field>
          <Field label="Mulai"><Input type="date"  value={start} onChange={(e) => setStart(e.target.value)} required /></Field>
          <Field label="Berakhir (opsional)"><Input type="date"  value={end} onChange={(e) => setEnd(e.target.value)} min={start} /></Field>
        </div>
        <label className="mb-3 flex items-start gap-2 text-sm"><Checkbox className="mt-0.5" checked={auto} onCheckedChange={(v) => setAuto(v === true)} />
          <span>Posting otomatis saat jatuh tempo<span className="block text-xs muted">Jika dimatikan, Anda akan diminta konfirmasi (cocok untuk tagihan yang nominalnya berubah-ubah).</span></span></label>
        <p className="text-xs muted">Bila tanggal mulai sudah lewat, transaksi yang terlewat akan langsung diposting.</p>
        <div className="mt-4 flex flex-wrap justify-end gap-2"><Button type="button" variant="outline" onClick={onClose}>Batal</Button><Button variant="default" disabled={busy}>Simpan</Button></div>
      </form>
    </Modal>
  );
}
