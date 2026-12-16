"use client";
import { FormEvent, useEffect, useState } from "react";
import { useRouter } from "next/navigation";
import { api } from "@/lib/api";
import { ErrorText, Field, Modal, PageHeader, useToast } from "@/components/ui";
import { useMaster } from "@/components/master";

export default function SettingsPage() {
  const { user, setUser, reload } = useMaster();
  const { toast } = useToast();
  const router = useRouter();
  const [name, setName] = useState(user.name);
  const [cur, setCur] = useState(""); const [nw, setNw] = useState(""); const [nw2, setNw2] = useState("");
  const [pwErr, setPwErr] = useState("");
  const [dark, setDark] = useState(false);
  const [reset, setReset] = useState(false);

  useEffect(() => setDark(document.documentElement.classList.contains("dark")), []);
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
        <section className="card">
          <h2 className="mb-3 font-bold">Profil</h2>
          <form onSubmit={saveProfile} className="flex items-end gap-2">
            <div className="flex-1"><Field label="Nama"><input className="input" value={name} onChange={(e) => setName(e.target.value)} maxLength={100} /></Field></div>
            <button className="btn btn-primary mb-3">Simpan</button>
          </form>
        </section>

        <section className="card">
          <h2 className="mb-3 font-bold">Tampilan</h2>
          <label className="flex items-center gap-3 text-sm"><input type="checkbox" checked={dark} onChange={(e) => setTheme(e.target.checked)} /> Mode gelap</label>
        </section>

        <section className="card">
          <h2 className="mb-3 font-bold">Ganti password</h2>
          <form onSubmit={changePw}>
            <ErrorText>{pwErr}</ErrorText>
            <Field label="Password saat ini"><input type="password" className="input" value={cur} onChange={(e) => setCur(e.target.value)} required autoComplete="current-password" /></Field>
            <div className="grid gap-3 sm:grid-cols-2">
              <Field label="Password baru" hint="Minimal 8 karakter"><input type="password" className="input" value={nw} onChange={(e) => setNw(e.target.value)} required minLength={8} autoComplete="new-password" /></Field>
              <Field label="Ulangi password baru"><input type="password" className="input" value={nw2} onChange={(e) => setNw2(e.target.value)} required autoComplete="new-password" /></Field>
            </div>
            <button className="btn btn-primary">Ganti password</button>
          </form>
        </section>

        <section className="card">
          <h2 className="mb-1 font-bold">Data & cadangan</h2>
          <p className="mb-3 text-sm muted">Unduh salinan data Anda. Untuk cadangan lengkap berkala, gunakan <code>pg_dump</code> pada database (lihat README).</p>
          <div className="flex flex-wrap gap-2">
            <a className="btn" href="/api/export/transactions.csv" download>⬇ Semua transaksi (CSV)</a>
            <a className="btn" href="/api/export/backup.json" download>⬇ Cadangan lengkap (JSON)</a>
          </div>
        </section>

        <section className="card">
          <h2 className="mb-3 font-bold">Sesi</h2>
          <button className="btn" onClick={logout}>Keluar</button>
        </section>

        <section className="card border-red-200 dark:border-red-900">
          <h2 className="mb-1 font-bold text-red-600">Zona berbahaya</h2>
          <p className="mb-3 text-sm muted">Menghapus seluruh transaksi, akun, anggaran, target, dan utang. Kategori dan akun bawaan dibuat ulang. Tidak bisa dibatalkan.</p>
          <button className="btn btn-danger" onClick={() => setReset(true)}>Hapus semua data</button>
        </section>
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
        <Field label="Password"><input type="password" className="input" value={pw} onChange={(e) => setPw(e.target.value)} required autoFocus /></Field>
        <div className="mt-4 flex justify-end gap-2"><button type="button" className="btn" onClick={onClose}>Batal</button><button className="btn btn-danger" disabled={busy}>Hapus semua</button></div>
      </form>
    </Modal>
  );
}
