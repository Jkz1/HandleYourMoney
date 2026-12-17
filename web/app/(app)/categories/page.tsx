"use client";
import { FormEvent, useState } from "react";
import { api } from "@/lib/api";
import { Category } from "@/lib/types";
import { COLORS, EMOJIS } from "@/lib/format";
import { ColorPicker, ConfirmModal, EmojiPicker, ErrorText, Field, Modal, PageHeader, useToast } from "@/components/common";
import { useMaster } from "@/components/master";
import { Button } from "@/components/ui/button";
import { Input } from "@/components/ui/input";
import { Card } from "@/components/ui/card";
import { Pencil, Plus, Trash2 } from "lucide-react";

export default function CategoriesPage() {
  const { categories, reload } = useMaster();
  const { toast } = useToast();
  const [edit, setEdit] = useState<Partial<Category> | null>(null);
  const [del, setDel] = useState<Category | null>(null);

  async function remove(c: Category) {
    try { await api(`/categories/${c.id}`, { method: "DELETE" }); toast("Kategori dihapus"); setDel(null); await reload(); }
    catch (e: any) { toast(e.message, "err"); }
  }
  const col = (kind: "expense" | "income", title: string) => (
    <Card >
      <div className="mb-3 flex items-center justify-between">
        <h2 className="font-bold">{title}</h2>
        <Button variant="outline" size="sm" onClick={() => setEdit({ kind })}><Plus /> Tambah</Button>
      </div>
      <ul className="divide-y divide-slate-100 dark:divide-slate-800">
        {categories.filter((c) => c.kind === kind).map((c) => (
          <li key={c.id} className="flex items-center gap-3 py-2 text-sm">
            <span className="flex h-9 w-9 items-center justify-center rounded-full text-lg" style={{ background: c.color + "30" }}>{c.icon}</span>
            <div className="min-w-0 flex-1"><div className="truncate font-medium">{c.name}</div><div className="text-xs muted">{c.tx_count} transaksi</div></div>
            <Button variant="ghost" size="icon-sm" onClick={() => setEdit(c)} aria-label={`Ubah ${c.name}`}><Pencil /></Button>
            <Button variant="ghost" size="icon-sm" onClick={() => setDel(c)} aria-label={`Hapus ${c.name}`}><Trash2 /></Button>
          </li>
        ))}
      </ul>
    </Card>
  );
  return (
    <div>
      <PageHeader title="Kategori" subtitle="Kelompokkan transaksi agar laporan lebih bermakna" />
      <div className="grid gap-4 md:grid-cols-2">{col("expense", "Pengeluaran")}{col("income", "Pemasukan")}</div>
      {edit && <CategoryModal cat={edit} onClose={() => setEdit(null)} onSaved={reload} />}
      {del && <ConfirmModal title="Hapus kategori?" message={<>Kategori <b>{del.name}</b> dihapus. {del.tx_count > 0 && `${del.tx_count} transaksi akan menjadi “Tanpa kategori”. `}Anggaran untuk kategori ini ikut terhapus.</>} onConfirm={() => remove(del)} onClose={() => setDel(null)} />}
    </div>
  );
}

function CategoryModal({ cat, onClose, onSaved }: { cat: Partial<Category>; onClose: () => void; onSaved: () => Promise<void> }) {
  const { toast } = useToast();
  const [name, setName] = useState(cat.name || "");
  const [icon, setIcon] = useState(cat.icon || "📦");
  const [color, setColor] = useState(cat.color || COLORS[6]);
  const [err, setErr] = useState("");
  const [busy, setBusy] = useState(false);
  async function submit(e: FormEvent) {
    e.preventDefault(); setErr(""); setBusy(true);
    try {
      const body = { name, kind: cat.kind, icon, color };
      if (cat.id) await api(`/categories/${cat.id}`, { method: "PUT", body }); else await api("/categories", { body });
      toast("Kategori disimpan"); await onSaved(); onClose();
    } catch (e: any) { setErr(e.message); } finally { setBusy(false); }
  }
  return (
    <Modal title={`${cat.id ? "Ubah" : "Tambah"} kategori ${cat.kind === "income" ? "pemasukan" : "pengeluaran"}`} onClose={onClose}>
      <form onSubmit={submit}>
        <ErrorText>{err}</ErrorText>
        <Field label="Nama"><Input  value={name} onChange={(e) => setName(e.target.value)} required maxLength={50} /></Field>
        <Field label="Ikon"><EmojiPicker value={icon} onChange={setIcon} emojis={EMOJIS} /></Field>
        <Field label="Warna"><ColorPicker value={color} onChange={setColor} colors={COLORS} /></Field>
        <div className="mt-4 flex flex-wrap justify-end gap-2"><Button type="button" variant="outline" onClick={onClose}>Batal</Button><Button variant="default" disabled={busy}>Simpan</Button></div>
      </form>
    </Modal>
  );
}
