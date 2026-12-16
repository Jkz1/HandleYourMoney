"use client";
import { ChangeEvent, useEffect, useMemo, useState } from "react";
import { api, qs } from "@/lib/api";
import { useFetch } from "@/lib/hooks";
import { TxList, Tx } from "@/lib/types";
import { fmtDate, monthBounds, monthStr, rupiah, shiftMonth, todayStr, ymd } from "@/lib/format";
import { Amount, ConfirmModal, Empty, ErrorBox, ErrorText, Loading, Modal, PageHeader, useToast } from "@/components/common";
import { useMaster } from "@/components/master";
import { TxModal } from "@/components/txmodal";
import { TxItem } from "@/components/txitem";
import { mapCSV, parseCSV, ImportRow } from "@/lib/csv";
import { Button } from "@/components/ui/button";
import { Input } from "@/components/ui/input";
import { Card } from "@/components/ui/card";
import { NativeSelect, NativeSelectOption } from "@/components/ui/native-select";
import { ArrowLeftRight, Download, Plus, Search, Upload, X } from "lucide-react";
import { Checkbox } from "@/components/ui/checkbox";
import { Table, TableBody, TableCell, TableHead, TableHeader, TableRow } from "@/components/ui/table";

type Preset = "month" | "last" | "year" | "all" | "custom";

export default function TransactionsPage() {
  const { accounts, categories, reload: reloadMaster } = useMaster();
  const { toast } = useToast();
  const [preset, setPreset] = useState<Preset>("month");
  const [from, setFrom] = useState(monthBounds(monthStr()).from);
  const [to, setTo] = useState(monthBounds(monthStr()).to);
  const [kind, setKind] = useState("");
  const [accountId, setAccountId] = useState("");
  const [categoryId, setCategoryId] = useState("");
  const [q, setQ] = useState("");
  const [qDeb, setQDeb] = useState("");
  const [tag, setTag] = useState("");
  const [sort, setSort] = useState("");
  const [page, setPage] = useState(1);
  const [edit, setEdit] = useState<Tx | null | undefined>(undefined); // undefined = tutup, null = baru
  const [del, setDel] = useState<Tx | null>(null);
  const [sel, setSel] = useState<Set<number>>(new Set());
  const [bulk, setBulk] = useState(false);
  const [imp, setImp] = useState(false);

  useEffect(() => { const t = setTimeout(() => { setQDeb(q); setPage(1); }, 300); return () => clearTimeout(t); }, [q]);

  function applyPreset(p: Preset) {
    setPreset(p); setPage(1);
    const now = new Date();
    if (p === "month") { const b = monthBounds(monthStr()); setFrom(b.from); setTo(b.to); }
    if (p === "last") { const b = monthBounds(shiftMonth(monthStr(), -1)); setFrom(b.from); setTo(b.to); }
    if (p === "year") { setFrom(`${now.getFullYear()}-01-01`); setTo(`${now.getFullYear()}-12-31`); }
    if (p === "all") { setFrom(""); setTo(""); }
  }

  const filter = { from, to, kind, account_id: accountId, category_id: categoryId, q: qDeb, tag, sort };
  const path = `/transactions${qs({ ...filter, page, limit: 50 })}`;
  const { data, error, loading, reload } = useFetch<TxList>(path);
  const { data: tags } = useFetch<{ tag: string; count: number }[]>("/tags");

  useEffect(() => { const h = () => reload(); window.addEventListener("tx-changed", h); return () => window.removeEventListener("tx-changed", h); }, [reload]);
  useEffect(() => setSel(new Set()), [path]);

  const pages = data ? Math.max(1, Math.ceil(data.total / data.limit)) : 1;
  const exportHref = `/api/export/transactions.csv${qs({ ...filter, sort: "" })}`;

  async function remove(t: Tx) {
    try { await api(`/transactions/${t.id}`, { method: "DELETE" }); toast("Transaksi dihapus"); setDel(null); reload(); reloadMaster(); }
    catch (e: any) { toast(e.message, "err"); }
  }
  async function bulkRemove() {
    try { const r = await api<{ deleted: number }>("/transactions/bulk-delete", { body: { ids: [...sel] } }); toast(`${r.deleted} transaksi dihapus`); setBulk(false); setSel(new Set()); reload(); reloadMaster(); }
    catch (e: any) { toast(e.message, "err"); }
  }
  const toggle = (id: number) => setSel((s) => { const n = new Set(s); n.has(id) ? n.delete(id) : n.add(id); return n; });
  const allSel = !!data?.items.length && data.items.every((t) => sel.has(t.id));

  return (
    <div>
      <PageHeader title="Transaksi" subtitle={data ? `${data.total} transaksi` : undefined}>
        <Button variant="outline" onClick={() => setImp(true)}><Upload /> Impor CSV</Button>
        <Button asChild variant="outline"><a href={exportHref} download><Download /> Ekspor CSV</a></Button>
        <Button variant="default" onClick={() => setEdit(null)}><Plus /> Tambah</Button>
      </PageHeader>

      <Card className="mb-4 space-y-3">
        <div className="flex flex-wrap gap-1.5" role="group" aria-label="Rentang waktu">
          {([["month", "Bulan ini"], ["last", "Bulan lalu"], ["year", "Tahun ini"], ["all", "Semua"], ["custom", "Kustom"]] as [Preset, string][]).map(([p, l]) => (
            <Button key={p} size="sm" variant={preset === p ? "default" : "outline"} aria-pressed={preset === p} onClick={() => p === "custom" ? setPreset("custom") : applyPreset(p)}>{l}</Button>
          ))}
          {preset === "custom" && (
            <>
              <Input type="date" className="w-auto py-1" value={from} onChange={(e) => { setFrom(e.target.value); setPage(1); }} aria-label="Dari tanggal" />
              <span className="self-center muted">–</span>
              <Input type="date" className="w-auto py-1" value={to} onChange={(e) => { setTo(e.target.value); setPage(1); }} aria-label="Sampai tanggal" />
            </>
          )}
        </div>
        <div className="grid grid-cols-2 gap-2 md:grid-cols-4 xl:grid-cols-6">
          <div className="relative col-span-2"><Search className="pointer-events-none absolute left-2.5 top-1/2 size-4 -translate-y-1/2 text-muted-foreground" aria-hidden /><Input className="pl-8" placeholder="Cari catatan…" value={q} onChange={(e) => setQ(e.target.value)} aria-label="Cari" /></div>
          <NativeSelect  value={kind} onChange={(e) => { setKind(e.target.value); setPage(1); }} aria-label="Jenis">
            <NativeSelectOption value="">Semua jenis</NativeSelectOption><NativeSelectOption value="expense">Pengeluaran</NativeSelectOption><NativeSelectOption value="income">Pemasukan</NativeSelectOption><NativeSelectOption value="transfer">Transfer</NativeSelectOption>
          </NativeSelect>
          <NativeSelect  value={accountId} onChange={(e) => { setAccountId(e.target.value); setPage(1); }} aria-label="Akun">
            <NativeSelectOption value="">Semua akun</NativeSelectOption>{accounts.map((a) => <NativeSelectOption key={a.id} value={a.id}>{a.name}</NativeSelectOption>)}
          </NativeSelect>
          <NativeSelect  value={categoryId} onChange={(e) => { setCategoryId(e.target.value); setPage(1); }} aria-label="Kategori">
            <NativeSelectOption value="">Semua kategori</NativeSelectOption><NativeSelectOption value="none">Tanpa kategori</NativeSelectOption>
            {categories.map((c) => <NativeSelectOption key={c.id} value={c.id}>{c.icon} {c.name} ({c.kind === "income" ? "masuk" : "keluar"})</NativeSelectOption>)}
          </NativeSelect>
          <NativeSelect  value={sort} onChange={(e) => { setSort(e.target.value); setPage(1); }} aria-label="Urutkan">
            <NativeSelectOption value="">Terbaru</NativeSelectOption><NativeSelectOption value="date_asc">Terlama</NativeSelectOption><NativeSelectOption value="amount_desc">Terbesar</NativeSelectOption><NativeSelectOption value="amount_asc">Terkecil</NativeSelectOption>
          </NativeSelect>
        </div>
        {tags && tags.length > 0 && (
          <div className="flex flex-wrap gap-1.5">
            {tag && <Button variant="outline" size="sm" onClick={() => { setTag(""); setPage(1); }}><X /> #{tag}</Button>}
            {!tag && tags.slice(0, 12).map((t) => <button key={t.tag} className="rounded-full bg-slate-100 px-2.5 py-0.5 text-xs hover:bg-slate-200 dark:bg-slate-800 dark:hover:bg-slate-700" onClick={() => { setTag(t.tag); setPage(1); }}>#{t.tag} <span className="muted">{t.count}</span></button>)}
          </div>
        )}
      </Card>

      {data && (
        <div className="mb-3 grid grid-cols-3 gap-3 text-sm">
          <Card className="py-3"><div className="text-xs muted">Pemasukan</div><div className="font-semibold tabular-nums text-emerald-600 dark:text-emerald-400">{rupiah(data.sum_income)}</div></Card>
          <Card className="py-3"><div className="text-xs muted">Pengeluaran</div><div className="font-semibold tabular-nums text-red-600 dark:text-red-400">{rupiah(data.sum_expense)}</div></Card>
          <Card className="py-3"><div className="text-xs muted">Selisih</div><div className="font-semibold tabular-nums">{rupiah(data.sum_income - data.sum_expense)}</div></Card>
        </div>
      )}

      {sel.size > 0 && (
        <div className="mb-3 flex items-center justify-between rounded-md bg-brand-50 px-4 py-2 text-sm dark:bg-slate-800">
          <span>{sel.size} dipilih</span>
          <div className="flex gap-2"><Button variant="outline" size="sm" onClick={() => setSel(new Set())}>Batal</Button><Button variant="destructive" size="sm" onClick={() => setBulk(true)}>Hapus</Button></div>
        </div>
      )}

      {!data ? (error ? <ErrorBox error={error} retry={reload} /> : <Loading />) : data.items.length === 0 ? (
        <Card ><Empty title="Tidak ada transaksi">Ubah filter atau tekan “Tambah” untuk mencatat transaksi.</Empty></Card>
      ) : (
        <Card className={`overflow-hidden p-0 ${loading ? "opacity-70" : ""}`}>
          <ul className="divide-y divide-slate-100 md:hidden dark:divide-slate-800">
            {data.items.map((t) => (
              <li key={t.id} className="flex items-center gap-2 px-3 py-1">
                <Checkbox checked={sel.has(t.id)} onCheckedChange={() => toggle(t.id)} aria-label={`Pilih transaksi ${t.id}`} />
                <div className="min-w-0 flex-1"><TxItem tx={t} onClick={() => setEdit(t)} /></div>
                <Button variant="ghost" size="sm" onClick={() => setDel(t)} aria-label="Hapus">🗑️</Button>
              </li>
            ))}
          </ul>
          <Table className="hidden w-full md:table">
            <TableHeader className="hidden border-b border-slate-200 md:table-header-group dark:border-slate-800">
              <TableRow>
                <TableHead className="w-10"><Checkbox checked={allSel} onCheckedChange={() => setSel(allSel ? new Set() : new Set(data.items.map((t) => t.id)))} aria-label="Pilih semua" /></TableHead>
                <TableHead >Tanggal</TableHead><TableHead >Keterangan</TableHead><TableHead >Kategori</TableHead><TableHead >Akun</TableHead><TableHead className="text-right">Jumlah</TableHead><TableHead className="w-24" />
              </TableRow>
            </TableHeader>
            <TableBody >
              {data.items.map((t) => (
                <TableRow key={t.id} className="hover:bg-slate-50 dark:hover:bg-slate-800/50">
                  <TableCell ><Checkbox checked={sel.has(t.id)} onCheckedChange={() => toggle(t.id)} aria-label={`Pilih transaksi ${t.id}`} /></TableCell>
                  <TableCell className="whitespace-nowrap">{fmtDate(t.date)}</TableCell>
                  <TableCell className="min-w-0 max-w-xs">
                    <div className="truncate">{t.kind === "transfer" ? "Transfer" : t.note || <span className="muted">-</span>}</div>
                    {t.note && t.kind === "transfer" && <div className="truncate text-xs muted">{t.note}</div>}
                    {t.tags.length > 0 && <div className="mt-0.5 flex flex-wrap gap-1">{t.tags.map((g) => <span key={g} className="rounded bg-slate-100 px-1.5 text-[11px] dark:bg-slate-800">#{g}</span>)}</div>}
                    <div className="mt-0.5 text-xs muted md:hidden">{t.kind === "transfer" ? `${t.account_name} → ${t.to_account_name}` : `${t.category_icon || ""} ${t.category_name || "Tanpa kategori"} · ${t.account_name}`}</div>
                  </TableCell>
                  <TableCell className="hidden md:table-cell">{t.kind === "transfer" ? <span className="inline-flex items-center gap-1"><ArrowLeftRight className="size-3.5" aria-hidden />Transfer</span> : t.category_name ? `${t.category_icon} ${t.category_name}` : <span className="muted">-</span>}</TableCell>
                  <TableCell className="hidden md:table-cell">{t.kind === "transfer" ? `${t.account_name} → ${t.to_account_name}` : t.account_name}</TableCell>
                  <TableCell className="text-right whitespace-nowrap font-medium"><Amount value={t.amount} kind={t.kind} /></TableCell>
                  <TableCell className="text-right whitespace-nowrap">
                    <Button variant="ghost" size="sm" onClick={() => setEdit(t)} aria-label="Ubah">✏️</Button>
                    <Button variant="ghost" size="sm" onClick={() => setDel(t)} aria-label="Hapus">🗑️</Button>
                  </TableCell>
                </TableRow>
              ))}
            </TableBody>
          </Table>
        </Card>
      )}

      {pages > 1 && (
        <div className="mt-4 flex items-center justify-center gap-3 text-sm">
          <Button variant="outline" size="sm" disabled={page <= 1} onClick={() => setPage(page - 1)}>‹ Sebelumnya</Button>
          <span className="muted">Halaman {page} dari {pages}</span>
          <Button variant="outline" size="sm" disabled={page >= pages} onClick={() => setPage(page + 1)}>Berikutnya ›</Button>
        </div>
      )}

      {edit !== undefined && <TxModal tx={edit} onClose={() => setEdit(undefined)} onSaved={reload} />}
      {del && <ConfirmModal title="Hapus transaksi?" message={<>Transaksi <b>{rupiah(del.amount)}</b> tanggal {fmtDate(del.date)} akan dihapus dan saldo akun disesuaikan.</>} onConfirm={() => remove(del)} onClose={() => setDel(null)} />}
      {bulk && <ConfirmModal title={`Hapus ${sel.size} transaksi?`} message="Tindakan ini tidak bisa dibatalkan." onConfirm={bulkRemove} onClose={() => setBulk(false)} />}
      {imp && <ImportModal onClose={() => setImp(false)} onDone={() => { reload(); reloadMaster(); }} defaultAccount={accounts.find((a) => !a.archived)?.name || "Tunai"} />}
    </div>
  );
}

function ImportModal({ onClose, onDone, defaultAccount }: { onClose: () => void; onDone: () => void; defaultAccount: string }) {
  const { toast } = useToast();
  const [rows, setRows] = useState<ImportRow[]>([]);
  const [errors, setErrors] = useState<string[]>([]);
  const [fileName, setFileName] = useState("");
  const [err, setErr] = useState("");
  const [busy, setBusy] = useState(false);

  async function onFile(e: ChangeEvent<HTMLInputElement>) {
    const f = e.target.files?.[0];
    if (!f) return;
    setFileName(f.name); setErr("");
    if (f.size > 8 * 1024 * 1024) { setErr("File terlalu besar (maks 8 MB)"); return; }
    const res = mapCSV(parseCSV(await f.text()), defaultAccount);
    setRows(res.rows); setErrors(res.errors);
  }
  async function run() {
    setBusy(true); setErr("");
    try {
      const r = await api<{ imported: number }>("/import/transactions", { body: { rows } });
      toast(`${r.imported} transaksi diimpor`); onDone(); onClose();
    } catch (e: any) { setErr(e.message); } finally { setBusy(false); }
  }
  return (
    <Modal title="Impor transaksi dari CSV" onClose={onClose} wide>
      <p className="mb-3 text-sm muted">
        Kolom yang dikenali: <code>tanggal</code>, <code>jumlah</code> (wajib), <code>jenis</code> (pemasukan/pengeluaran/transfer), <code>akun</code>, <code>akun_tujuan</code>, <code>kategori</code>, <code>catatan</code>, <code>tag</code>.
        Jika <code>jenis</code> kosong, jumlah negatif dianggap pengeluaran. Akun dan kategori yang belum ada dibuat otomatis. Format tanggal: YYYY-MM-DD atau DD/MM/YYYY.
        Anda bisa memakai file hasil <b>Ekspor CSV</b> sebagai contoh format.
      </p>
      <input type="file" accept=".csv,text/csv" onChange={onFile} className="mb-3 block w-full text-sm" aria-label="Pilih file CSV" />
      <ErrorText>{err}</ErrorText>
      {errors.length > 0 && <div className="mb-3 max-h-28 overflow-auto rounded-lg bg-amber-50 p-2 text-xs text-amber-800 dark:bg-amber-950 dark:text-amber-200">{errors.slice(0, 20).map((e, i) => <div key={i}>{e}</div>)}{errors.length > 20 && <div>…dan {errors.length - 20} lainnya</div>}</div>}
      {rows.length > 0 && (
        <>
          <div className="mb-2 text-sm font-medium">{fileName}: {rows.length} baris siap diimpor</div>
          <div className="mb-3 max-h-48 overflow-auto rounded-lg border border-slate-200 dark:border-slate-800">
            <Table className="w-full text-xs"><TableHeader><TableRow><TableHead >Tanggal</TableHead><TableHead >Jenis</TableHead><TableHead >Jumlah</TableHead><TableHead >Akun</TableHead><TableHead >Kategori</TableHead></TableRow></TableHeader>
              <TableBody>{rows.slice(0, 8).map((r, i) => <TableRow key={i}><TableCell className="px-3 py-1">{r.date}</TableCell><TableCell className="px-3 py-1">{r.kind}</TableCell><TableCell className="px-3 py-1">{rupiah(r.amount)}</TableCell><TableCell className="px-3 py-1">{r.account}</TableCell><TableCell className="px-3 py-1">{r.category}</TableCell></TableRow>)}</TableBody></Table>
          </div>
        </>
      )}
      <div className="flex flex-wrap justify-end gap-2"><Button variant="outline" onClick={onClose}>Batal</Button><Button variant="default" disabled={!rows.length || busy} onClick={run}>{busy ? "Mengimpor…" : `Impor ${rows.length || ""} baris`}</Button></div>
    </Modal>
  );
}
