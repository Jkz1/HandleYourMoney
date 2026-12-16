"use client";
import { FormEvent, useEffect, useState } from "react";
import { useRouter } from "next/navigation";
import { api } from "@/lib/api";
import { ErrorText, Field, Wordmark } from "@/components/common";
import { Button } from "@/components/ui/button";
import { Input } from "@/components/ui/input";

export default function LoginPage() {
  const router = useRouter();
  const [mode, setMode] = useState<"login" | "register">("login");
  const [open, setOpen] = useState(false);
  const [email, setEmail] = useState("");
  const [name, setName] = useState("");
  const [password, setPassword] = useState("");
  const [err, setErr] = useState("");
  const [busy, setBusy] = useState(false);

  useEffect(() => {
    api("/auth/me").then(() => router.replace("/")).catch(() => {});
    api<{ registration_open: boolean }>("/auth/status").then((s) => {
      setOpen(s.registration_open);
      if (s.registration_open) setMode("register"); // belum ada pengguna: langsung daftar
    }).catch(() => {});
  }, [router]);

  async function submit(e: FormEvent) {
    e.preventDefault();
    setErr(""); setBusy(true);
    try {
      await api(mode === "login" ? "/auth/login" : "/auth/register", { body: { email, name, password } });
      router.replace("/");
    } catch (e: any) {
      setErr(e.message);
    } finally {
      setBusy(false);
    }
  }

  return (
    <main className="grid min-h-screen md:grid-cols-[1.1fr_1fr]">
      <section className="panel flex flex-col justify-between rounded-none p-8 md:p-12">
        <Wordmark className="!text-4xl md:!text-6xl" />
        <p className="mt-10 max-w-md text-2xl italic leading-snug md:mt-0 md:text-4xl" style={{ fontFamily: "var(--font-display)" }}>
          Semua catatan keuangan Anda tersimpan di server Anda sendiri.
        </p>
      </section>

      <section className="flex items-center justify-center p-6 md:p-12">
        <form onSubmit={submit} className="w-full max-w-sm">
          <h1 className="dbl mb-6 pb-3 text-3xl font-extrabold tracking-tight">{mode === "login" ? "Masuk" : "Buat akun pertama"}</h1>
          <ErrorText>{err}</ErrorText>
          {mode === "register" && <Field label="Nama"><Input  value={name} onChange={(e) => setName(e.target.value)} autoComplete="name" /></Field>}
          <Field label="Email"><Input type="email"  value={email} onChange={(e) => setEmail(e.target.value)} required autoComplete="email" autoFocus /></Field>
          <Field label="Password" hint={mode === "register" ? "Minimal 8 karakter" : undefined}>
            <Input type="password"  value={password} onChange={(e) => setPassword(e.target.value)} required minLength={mode === "register" ? 8 : undefined} autoComplete={mode === "login" ? "current-password" : "new-password"} />
          </Field>
          <Button variant="default" className="mt-2 w-full py-2.5" disabled={busy}>{busy ? "Memproses…" : mode === "login" ? "Masuk" : "Daftar"}</Button>
          {open && (
            <button type="button" className="mt-4 w-full text-center text-sm text-brand-600 underline-offset-4 hover:underline" onClick={() => setMode(mode === "login" ? "register" : "login")}>
              {mode === "login" ? "Belum punya akun? Daftar" : "Sudah punya akun? Masuk"}
            </button>
          )}
        </form>
      </section>
    </main>
  );
}
