"use client";
import { FormEvent, useEffect, useState } from "react";
import { useRouter } from "next/navigation";
import { api } from "@/lib/api";
import { ErrorText, Field, Modal, PageHeader, useToast } from "@/components/common";
import { useMaster } from "@/components/master";
import { Button } from "@/components/ui/button";
import { Input } from "@/components/ui/input";
import { Card } from "@/components/ui/card";
import { Check, Download } from "lucide-react";
import { applyPalette, DEFAULT_PALETTE, PALETTES } from "@/lib/theme";
import { Switch } from "@/components/ui/switch";

export default function SettingsPage() {
  const { user, setUser, reload } = useMaster();
  const { toast } = useToast();
  const router = useRouter();
  const [name, setName] = useState(user.name);
  const [cur, setCur] = useState(""); const [nw, setNw] = useState(""); const [nw2, setNw2] = useState("");
  const [pwErr, setPwErr] = useState("");
  const [dark, setDark] = useState(false);
  const [reset, setReset] = useState(false);

  const [palette, setPalette] = useState(DEFAULT_PALETTE);
  useEffect(() => {
    setDark(document.documentElement.classList.contains("dark"));
    setPalette(document.documentElement.getAttribute("data-palette") || DEFAULT_PALETTE);
  }, []);
  function choosePalette(id: string) { setPalette(id); applyPalette(id); }
  function setTheme(d: boolean) {
    setDark(d);
    document.documentElement.classList.toggle("dark", d);
    try { localStorage.setItem("theme", d ? "dark" : "light"); } catch { /* abaikan */ }
  }
  async function saveProfile(e: FormEvent) {
    e.preventDefault();
    try { setUser(await api("/auth/profile", { method: "PUT", body: { name } })); toast("Profil disimpan"); } catch (e: any) { toast(e.message, "err"); }
  }
  async function changePw(e: FormEvent) {
    e.preventDefault(); setPwErr("");
    if (nw !== nw2) return setPwErr("Konfirmasi password tidak sama");
    try { await api("/auth/password", { method: "PUT", body: { current: cur, new: nw } }); toast("Password diganti; perangkat lain dikeluarkan"); setCur(""); setNw(""); setNw2(""); }
    catch (e: any) { setPwErr(e.message); }
  }
  async function logout() { await api("/auth/logout", { method: "POST", body: {} }); router.replace("/login"); }

  return (
    <div className="max-w-2xl">
      <PageHeader title="Pengaturan" subtitle={user.email} />
      <div className="space-y-4">
        <Card >
          <h2 className="mb-3 font-bold">Profil</h2>
          <form onSubmit={saveProfile} className="flex items-end gap-2">
            <div className="flex-1"><Field label="Nama"><Input  value={name} onChange={(e) => setName(e.target.value)} maxLength={100} /></Field></div>
            <Button variant="default" className="mb-3">Simpan</Button>
          </form>
        </Card>

        <Card >
          <h2 className="mb-3 font-bold">Tampilan</h2>
          <label className="flex items-center gap-3 text-sm"><Switch checked={dark} onCheckedChange={(v) => setTheme(v)} /> Mode gelap</label>
          <p id="palet-label" className="mb-2 mt-5 text-sm font-semibold">Palet warna</p>
          <div role="radiogroup" aria-labelledby="palet-label" className="grid gap-2 sm:grid-cols-2">
            {PALETTES.map((p) => (
              <button key={p.id} type="button" role="radio" aria-checked={palette === p.id} onClick={() => choosePalette(p.id)}
                className={`flex min-h-11 items-center gap-3 rounded-md border p-3 text-left transition-colors hover:bg-muted ${palette === p.id ? "border-primary ring-1 ring-primary" : "border-border"}`}>
                <span aria-hidden className="flex shrink-0 overflow-hidden rounded-sm border border-border">
                  {p.swatch.map((c) => <span key={c} className="block h-8 w-5" style={{ background: c }} />)}
                </span>
                <span className="min-w-0 flex-1">
                  <span className="block text-sm font-bold">{p.name}</span>
                  <span className="muted block text-xs">{p.note}</span>
                </span>
                {palette === p.id && <Check aria-hidden className="size-4 shrink-0 text-primary" />}
              </button>
            ))}
          </div>
        </Card>

        <Card >
          <h2 className="mb-3 font-bold">Ganti password</h2>
          <form onSubmit={changePw}>
            <ErrorText>{pwErr}</ErrorText>
            <Field label="Password saat ini"><Input type="password"  value={cur} onChange={(e) => setCur(e.target.value)} required autoComplete="current-password" /></Field>
            <div className="grid gap-3 sm:grid-cols-2">
              <Field label="Password baru" hint="Minimal 8 karakter"><Input type="password"  value={nw} onChange={(e) => setNw(e.target.value)} required minLength={8} autoComplete="new-password" /></Field>
              <Field label="Ulangi password baru"><Input type="password"  value={nw2} onChange={(e) => setNw2(e.target.value)} required autoComplete="new-password" /></Field>
            </div>
            <Button variant="default">Ganti password</Button>
          </form>
        </Card>

        <Card >
          <h2 className="mb-1 font-bold">Data & cadangan</h2>
          <p className="mb-3 text-sm muted">Unduh salinan data Anda. Untuk cadangan lengkap berkala, gunakan <code>pg_dump</code> pada database (lihat README).</p>
          <div className="flex flex-wrap gap-2">
            <Button asChild variant="outline"><a href="/api/export/transactions.csv" download><Download /> Semua transaksi (CSV)</a></Button>
            <Button asChild variant="outline"><a href="/api/export/backup.json" download><Download /> Cadangan lengkap (JSON)</a></Button>
          </div>
        </Card>

        <Card >
          <h2 className="mb-3 font-bold">Sesi</h2>
          <Button variant="outline" onClick={logout}>Keluar</Button>
        </Card>

        <Card className="border-red-200 dark:border-red-900">
          <h2 className="mb-1 font-bold text-red-600">Zona berbahaya</h2>
          <p className="mb-3 text-sm muted">Menghapus seluruh transaksi, akun, anggaran, target, dan utang. Kategori dan akun bawaan dibuat ulang. Tidak bisa dibatalkan.</p>
          <Button variant="destructive" onClick={() => setReset(true)}>Hapus semua data</Button>
        </Card>
      </div>
      {reset && <ResetModal onClose={() => setReset(false)} onDone={async () => { await reload(); toast("Semua data dihapus"); }} />}
    </div>
  );
}

function ResetModal({ onClose, onDone }: { onClose: () => void; onDone: () => void }) {
  const [pw, setPw] = useState(""); const [err, setErr] = useState(""); const [busy, setBusy] = useState(false);
  async function submit(e: FormEvent) {
    e.preventDefault(); setErr(""); setBusy(true);
    try { await api("/auth/reset-data", { body: { password: pw } }); onDone(); onClose(); } catch (e: any) { setErr(e.message); } finally { setBusy(false); }
  }
  return (
    <Modal title="Hapus semua data?" onClose={onClose}>
      <form onSubmit={submit}>
        <p className="mb-3 text-sm">Ketik password Anda untuk melanjutkan. Disarankan mengunduh cadangan JSON terlebih dahulu.</p>
        <ErrorText>{err}</ErrorText>
        <Field label="Password"><Input type="password"  value={pw} onChange={(e) => setPw(e.target.value)} required autoFocus /></Field>
        <div className="mt-4 flex flex-wrap justify-end gap-2"><Button type="button" variant="outline" onClick={onClose}>Batal</Button><Button variant="destructive" disabled={busy}>Hapus semua</Button></div>
      </form>
    </Modal>
  );
}
