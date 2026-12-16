"use client";
import { ChangeEvent, useEffect, useMemo, useState } from "react";
import { api, qs } from "@/lib/api";
import { useFetch } from "@/lib/hooks";
import { TxList, Tx } from "@/lib/types";
import { fmtDate, monthBounds, monthStr, rupiah, shiftMonth, todayStr, ymd } from "@/lib/format";
import { Amount, ConfirmModal, Empty, ErrorBox, ErrorText, Loading, Modal, PageHeader, useToast } from "@/components/ui";
import { useMaster } from "@/components/master";
import { TxModal } from "@/components/txmodal";
import { TxItem } from "@/components/txitem";
import { mapCSV, parseCSV, ImportRow } from "@/lib/csv";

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
        <button className="btn" onClick={() => setImp(true)}>⬆ Impor CSV</button>
        <a className="btn" href={exportHref} download>⬇ Ekspor CSV</a>
        <button className="btn btn-primary" onClick={() => setEdit(null)}>+ Tambah</button>
      </PageHeader>

      <div className="card mb-4 space-y-3">
        <div className="flex flex-wrap gap-1.5" role="group" aria-label="Rentang waktu">
          {([["month", "Bulan ini"], ["last", "Bulan lalu"], ["year", "Tahun ini"], ["all", "Semua"], ["custom", "Kustom"]] as [Preset, string][]).map(([p, l]) => (
            <button key={p} className={`btn btn-sm ${preset === p ? "btn-primary" : ""}`} onClick={() => p === "custom" ? setPreset("custom") : applyPreset(p)}>{l}</button>
          ))}
          {preset === "custom" && (
            <>
              <input type="date" className="input w-auto py-1" value={from} onChange={(e) => { setFrom(e.target.value); setPage(1); }} aria-label="Dari tanggal" />
              <span className="self-center muted">–</span>
              <input type="date" className="input w-auto py-1" value={to} onChange={(e) => { setTo(e.target.value); setPage(1); }} aria-label="Sampai tanggal" />
            </>
          )}
        </div>
        <div className="grid grid-cols-2 gap-2 md:grid-cols-6">
          <input className="input col-span-2" placeholder="🔍 Cari catatan…" value={q} onChange={(e) => setQ(e.target.value)} aria-label="Cari" />
          <select className="input" value={kind} onChange={(e) => { setKind(e.target.value); setPage(1); }} aria-label="Jenis">
            <option value="">Semua jenis</option><option value="expense">Pengeluaran</option><option value="income">Pemasukan</option><option value="transfer">Transfer</option>
          </select>
          <select className="input" value={accountId} onChange={(e) => { setAccountId(e.target.value); setPage(1); }} aria-label="Akun">
            <option value="">Semua akun</option>{accounts.map((a) => <option key={a.id} value={a.id}>{a.name}</option>)}
          </select>
          <select className="input" value={categoryId} onChange={(e) => { setCategoryId(e.target.value); setPage(1); }} aria-label="Kategori">
            <option value="">Semua kategori</option><option value="none">Tanpa kategori</option>
            {categories.map((c) => <option key={c.id} value={c.id}>{c.icon} {c.name} ({c.kind === "income" ? "masuk" : "keluar"})</option>)}
          </select>
          <select className="input" value={sort} onChange={(e) => { setSort(e.target.value); setPage(1); }} aria-label="Urutkan">
            <option value="">Terbaru</option><option value="date_asc">Terlama</option><option value="amount_desc">Terbesar</option><option value="amount_asc">Terkecil</option>
          </select>
        </div>
        {tags && tags.length > 0 && (
          <div className="flex flex-wrap gap-1.5">
            {tag && <button className="btn btn-sm" onClick={() => { setTag(""); setPage(1); }}>✕ #{tag}</button>}
            {!tag && tags.slice(0, 12).map((t) => <button key={t.tag} className="rounded-full bg-slate-100 px-2.5 py-0.5 text-xs hover:bg-slate-200 dark:bg-slate-800 dark:hover:bg-slate-700" onClick={() => { setTag(t.tag); setPage(1); }}>#{t.tag} <span className="muted">{t.count}</span></button>)}
          </div>
        )}
      </div>

      {data && (
        <div className="mb-3 grid grid-cols-3 gap-3 text-sm">
          <div className="card py-3"><div className="text-xs muted">Pemasukan</div><div className="font-semibold tabular-nums text-emerald-600 dark:text-emerald-400">{rupiah(data.sum_income)}</div></div>
          <div className="card py-3"><div className="text-xs muted">Pengeluaran</div><div className="font-semibold tabular-nums text-red-600 dark:text-red-400">{rupiah(data.sum_expense)}</div></div>
          <div className="card py-3"><div className="text-xs muted">Selisih</div><div className="font-semibold tabular-nums">{rupiah(data.sum_income - data.sum_expense)}</div></div>
        </div>
      )}

      {sel.size > 0 && (
        <div className="mb-3 flex items-center justify-between rounded-md bg-brand-50 px-4 py-2 text-sm dark:bg-slate-800">
          <span>{sel.size} dipilih</span>
          <div className="flex gap-2"><button className="btn btn-sm" onClick={() => setSel(new Set())}>Batal</button><button className="btn btn-sm btn-danger" onClick={() => setBulk(true)}>Hapus</button></div>
        </div>
      )}

      {!data ? (error ? <ErrorBox error={error} retry={reload} /> : <Loading />) : data.items.length === 0 ? (
        <div className="card"><Empty icon="🧾" title="Tidak ada transaksi">Ubah filter atau tekan “Tambah” untuk mencatat transaksi.</Empty></div>
      ) : (
        <div className={`card overflow-hidden p-0 ${loading ? "opacity-70" : ""}`}>
          <ul className="divide-y divide-slate-100 md:hidden dark:divide-slate-800">
            {data.items.map((t) => (
              <li key={t.id} className="flex items-center gap-2 px-3 py-1">
                <input type="checkbox" checked={sel.has(t.id)} onChange={() => toggle(t.id)} aria-label={`Pilih transaksi ${t.id}`} />
                <div className="min-w-0 flex-1"><TxItem tx={t} onClick={() => setEdit(t)} /></div>
                <button className="btn btn-ghost btn-sm" onClick={() => setDel(t)} aria-label="Hapus">🗑️</button>
              </li>
            ))}
          </ul>
          <table className="hidden w-full md:table">
            <thead className="hidden border-b border-slate-200 md:table-header-group dark:border-slate-800">
              <tr>
                <th className="th w-10"><input type="checkbox" checked={allSel} onChange={() => setSel(allSel ? new Set() : new Set(data.items.map((t) => t.id)))} aria-label="Pilih semua" /></th>
                <th className="th">Tanggal</th><th className="th">Keterangan</th><th className="th">Kategori</th><th className="th">Akun</th><th className="th text-right">Jumlah</th><th className="th w-24" />
              </tr>
            </thead>
            <tbody className="divide-y divide-slate-100 dark:divide-slate-800">
              {data.items.map((t) => (
                <tr key={t.id} className="hover:bg-slate-50 dark:hover:bg-slate-800/50">
                  <td className="td"><input type="checkbox" checked={sel.has(t.id)} onChange={() => toggle(t.id)} aria-label={`Pilih transaksi ${t.id}`} /></td>
                  <td className="td whitespace-nowrap">{fmtDate(t.date)}</td>
                  <td className="td min-w-0 max-w-xs">
                    <div className="truncate">{t.kind === "transfer" ? "Transfer" : t.note || <span className="muted">-</span>}</div>
                    {t.note && t.kind === "transfer" && <div className="truncate text-xs muted">{t.note}</div>}
                    {t.tags.length > 0 && <div className="mt-0.5 flex flex-wrap gap-1">{t.tags.map((g) => <span key={g} className="rounded bg-slate-100 px-1.5 text-[11px] dark:bg-slate-800">#{g}</span>)}</div>}
                    <div className="mt-0.5 text-xs muted md:hidden">{t.kind === "transfer" ? `${t.account_name} → ${t.to_account_name}` : `${t.category_icon || ""} ${t.category_name || "Tanpa kategori"} · ${t.account_name}`}</div>
                  </td>
                  <td className="td hidden md:table-cell">{t.kind === "transfer" ? "🔀 Transfer" : t.category_name ? `${t.category_icon} ${t.category_name}` : <span className="muted">-</span>}</td>
                  <td className="td hidden md:table-cell">{t.kind === "transfer" ? `${t.account_name} → ${t.to_account_name}` : t.account_name}</td>
                  <td className="td text-right whitespace-nowrap font-medium"><Amount value={t.amount} kind={t.kind} /></td>
                  <td className="td text-right whitespace-nowrap">
                    <button className="btn btn-ghost btn-sm" onClick={() => setEdit(t)} aria-label="Ubah">✏️</button>
                    <button className="btn btn-ghost btn-sm" onClick={() => setDel(t)} aria-label="Hapus">🗑️</button>
                  </td>
                </tr>
              ))}
            </tbody>
          </table>
        </div>
      )}

      {pages > 1 && (
        <div className="mt-4 flex items-center justify-center gap-3 text-sm">
          <button className="btn btn-sm" disabled={page <= 1} onClick={() => setPage(page - 1)}>‹ Sebelumnya</button>
          <span className="muted">Halaman {page} dari {pages}</span>
          <button className="btn btn-sm" disabled={page >= pages} onClick={() => setPage(page + 1)}>Berikutnya ›</button>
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
            <table className="w-full text-xs"><thead><tr><th className="th">Tanggal</th><th className="th">Jenis</th><th className="th">Jumlah</th><th className="th">Akun</th><th className="th">Kategori</th></tr></thead>
              <tbody>{rows.slice(0, 8).map((r, i) => <tr key={i}><td className="px-3 py-1">{r.date}</td><td className="px-3 py-1">{r.kind}</td><td className="px-3 py-1">{rupiah(r.amount)}</td><td className="px-3 py-1">{r.account}</td><td className="px-3 py-1">{r.category}</td></tr>)}</tbody></table>
          </div>
        </>
      )}
      <div className="flex justify-end gap-2"><button className="btn" onClick={onClose}>Batal</button><button className="btn btn-primary" disabled={!rows.length || busy} onClick={run}>{busy ? "Mengimpor…" : `Impor ${rows.length || ""} baris`}</button></div>
    </Modal>
  );
}
