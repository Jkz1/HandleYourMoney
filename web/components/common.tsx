"use client";
import { createContext, ReactNode, useCallback, useContext, useState } from "react";
import { toast as sonner } from "sonner";
import { monthLabel, shiftMonth } from "@/lib/format";
import { Button } from "@/components/ui/button";
import { Input } from "@/components/ui/input";
import { Card } from "@/components/ui/card";
import { Label } from "@/components/ui/label";
import { Progress as UiProgress } from "@/components/ui/progress";
import { Toaster } from "@/components/ui/sonner";
import { Dialog, DialogContent, DialogHeader, DialogTitle } from "@/components/ui/dialog";
import { AlertDialog, AlertDialogCancel, AlertDialogContent, AlertDialogDescription, AlertDialogFooter, AlertDialogHeader, AlertDialogTitle } from "@/components/ui/alert-dialog";
import { ChevronLeft, ChevronRight } from "lucide-react";

// ---------- Wordmark ----------
/** Wordmark dari tipografi: "my" miring, "Finance" tegak, dengan garis ganda akuntan di bawahnya (motif identitas). */
export function Wordmark({ className = "" }: { className?: string }) {
  return (
    <span className={`inline-block text-xl leading-none tracking-tight ${className}`} style={{ fontFamily: "var(--font-display)" }}>
      <i className="font-normal">my</i><b className="font-extrabold">Finance</b>
      <span aria-hidden className="mt-1 block h-[5px] border-y border-brand-400" />
    </span>
  );
}

// ---------- Toast ----------
// Pemberitahuan memakai Sonner (ShadCN). API useToast tetap sama agar semua halaman tidak perlu diubah.
interface ToastCtx { toast: (msg: string, type?: "ok" | "err") => void }
const ToastContext = createContext<ToastCtx>({ toast: () => {} });
export const useToast = () => useContext(ToastContext);

export function ToastProvider({ children }: { children: ReactNode }) {
  const toast = useCallback((msg: string, type: "ok" | "err" = "ok") => {
    if (type === "err") sonner.error(msg, { duration: 6000 });
    else sonner.success(msg, { duration: 4000 });
  }, []);
  return (
    <ToastContext.Provider value={{ toast }}>
      {children}
      <Toaster position="bottom-center" offset={24} mobileOffset={{ bottom: 88 }} />
    </ToastContext.Provider>
  );
}

// ---------- Modal ----------
// Dialog ShadCN (Radix): fokus terkunci di dalam, Escape dan klik di luar menutup, fokus kembali ke pemicu.
export function Modal({ title, onClose, children, wide }: { title: string; onClose: () => void; children: ReactNode; wide?: boolean }) {
  return (
    <Dialog open onOpenChange={(o) => { if (!o) onClose(); }}>
      <DialogContent aria-describedby={undefined} className={`block max-h-[92vh] overflow-y-auto overflow-x-hidden ${wide ? "sm:max-w-2xl" : "sm:max-w-md"}`}>
        <DialogHeader className="mb-4 pr-10 text-left">
          <DialogTitle className="text-xl font-bold">{title}</DialogTitle>
        </DialogHeader>
        {children}
      </DialogContent>
    </Dialog>
  );
}

// ---------- Confirm ----------
export function ConfirmModal({ title, message, confirmLabel = "Hapus", onConfirm, onClose }: {
  title: string; message: ReactNode; confirmLabel?: string; onConfirm: () => Promise<void> | void; onClose: () => void;
}) {
  const [busy, setBusy] = useState(false);
  return (
    <AlertDialog open onOpenChange={(o) => { if (!o && !busy) onClose(); }}>
      <AlertDialogContent>
        <AlertDialogHeader>
          <AlertDialogTitle className="text-xl font-bold">{title}</AlertDialogTitle>
          <AlertDialogDescription asChild><div>{message}</div></AlertDialogDescription>
        </AlertDialogHeader>
        <AlertDialogFooter>
          <AlertDialogCancel disabled={busy}>Batal</AlertDialogCancel>
          <Button variant="destructive" disabled={busy} onClick={async () => { setBusy(true); try { await onConfirm(); } finally { setBusy(false); } }}>
            {busy ? "Memproses…" : confirmLabel}
          </Button>
        </AlertDialogFooter>
      </AlertDialogContent>
    </AlertDialog>
  );
}

// ---------- Form ----------
export function Field({ label, children, hint }: { label: string; children: ReactNode; hint?: string }) {
  return (
    <Label className="mb-3 min-w-0 flex-col items-stretch gap-1.5 text-xs font-medium leading-normal text-muted-foreground">
      <span>{label}</span>
      {children}
      {hint && <span className="text-xs font-normal">{hint}</span>}
    </Label>
  );
}

/** Input rupiah: tampil dengan pemisah ribuan, nilai bilangan bulat. */
export function MoneyInput({ value, onChange, allowNegative, ...rest }: {
  value: number | ""; onChange: (v: number | "") => void; allowNegative?: boolean; placeholder?: string; autoFocus?: boolean; required?: boolean;
}) {
  const text = value === "" ? "" : new Intl.NumberFormat("id-ID").format(value);
  return (
    <div className="relative">
      <span className="pointer-events-none absolute left-3 top-1/2 -translate-y-1/2 text-sm muted">Rp</span>
      <Input className="pl-9 text-right tabular-nums" inputMode="numeric" value={text} {...rest}
        onChange={(e) => {
          const raw = e.target.value;
          const neg = allowNegative && raw.trim().startsWith("-");
          const digits = raw.replace(/\D/g, "").slice(0, 13);
          if (digits === "") return onChange("");
          onChange((neg ? -1 : 1) * Number(digits));
        }} />
    </div>
  );
}

export function ErrorText({ children }: { children?: string }) {
  if (!children) return null;
  return <div role="alert" className="mb-3 rounded-md bg-red-50 px-3 py-2 text-sm text-red-700 dark:bg-red-950 dark:text-red-300">{children}</div>;
}

// ---------- Tampilan ----------
export function PageHeader({ title, children, subtitle }: { title: string; subtitle?: string; children?: ReactNode }) {
  return (
    <div className="dbl mb-6 flex flex-wrap items-end justify-between gap-3 pb-3">
      <div>
        <h1 className="text-3xl font-extrabold leading-tight tracking-tight md:text-4xl">{title}</h1>
        {subtitle && <p className="mt-0.5 text-sm muted">{subtitle}</p>}
      </div>
      <div className="flex flex-wrap items-center gap-2">{children}</div>
    </div>
  );
}

export function Empty({ title, children }: { title: string; children?: ReactNode }) {
  return (
    <div className="flex flex-col items-center justify-center px-4 py-10 text-center">
      <div className="font-medium">{title}</div>
      {children && <div className="mt-1 max-w-sm text-sm muted">{children}</div>}
    </div>
  );
}

export function Loading() {
  return <div className="py-12 text-center italic muted" role="status" style={{ fontFamily: "var(--font-display)" }}>Memuat catatan…</div>;
}

export function ErrorBox({ error, retry }: { error: string; retry?: () => void }) {
  return (
    <Card className="text-center" role="alert">
      <div className="mb-2 text-red-600 dark:text-red-400">{error}</div>
      {retry && <Button variant="outline" size="sm" onClick={retry}>Coba lagi</Button>}
    </Card>
  );
}

export function Progress({ value, max, color, warn = true }: { value: number; max: number; color?: string; warn?: boolean }) {
  const pct = max > 0 ? Math.min(100, (value / max) * 100) : 0;
  const over = max > 0 && value > max;
  const ok = color || "var(--chart-income)";
  const bg = warn ? (over ? "var(--chart-expense)" : pct >= 80 ? "var(--chart-warn)" : ok) : ok;
  return <UiProgress value={pct} indicatorColor={bg} />;
}

export function MonthNav({ month, onChange }: { month: string; onChange: (m: string) => void }) {
  return (
    <div className="flex items-center gap-1">
      <Button variant="outline" size="icon-sm" onClick={() => onChange(shiftMonth(month, -1))} aria-label="Bulan sebelumnya"><ChevronLeft /></Button>
      <div className="relative">
        <div className="pointer-events-none flex h-8 w-40 items-center justify-center rounded-md border border-input bg-transparent px-3 text-sm font-medium dark:bg-input/30" style={{ fontFamily: "var(--font-display)" }}>{monthLabel(month)}</div>
        <input type="month" value={month} aria-label={`Pilih bulan, saat ini ${monthLabel(month)}`}
          className="absolute inset-0 h-full w-full cursor-pointer opacity-0"
          onClick={(e) => (e.currentTarget as HTMLInputElement).showPicker?.()}
          onChange={(e) => e.target.value && onChange(e.target.value)} />
      </div>
      <Button variant="outline" size="icon-sm" onClick={() => onChange(shiftMonth(month, 1))} aria-label="Bulan berikutnya"><ChevronRight /></Button>
    </div>
  );
}

export function ColorPicker({ value, onChange, colors }: { value: string; onChange: (c: string) => void; colors: string[] }) {
  return (
    <div className="flex flex-wrap gap-2">
      {colors.map((c) => (
        <button type="button" key={c} onClick={() => onChange(c)} aria-label={`Warna ${c}`} aria-pressed={value === c}
          className={`h-7 w-7 rounded-full ring-offset-2 transition dark:ring-offset-slate-900 ${value === c ? "ring-2 ring-slate-900 dark:ring-white" : ""}`} style={{ background: c }} />
      ))}
    </div>
  );
}

export function EmojiPicker({ value, onChange, emojis }: { value: string; onChange: (e: string) => void; emojis: string[] }) {
  return (
    <div className="flex flex-wrap gap-1">
      {emojis.map((e) => (
        <button type="button" key={e} onClick={() => onChange(e)} aria-pressed={value === e}
          className={`h-9 w-9 rounded-lg text-lg transition hover:bg-slate-100 dark:hover:bg-slate-800 ${value === e ? "bg-brand-100 ring-2 ring-brand-500 dark:bg-slate-700" : ""}`}>{e}</button>
      ))}
    </div>
  );
}

export function Amount({ value, kind, className = "" }: { value: number; kind?: "income" | "expense" | "transfer"; className?: string }) {
  const color = kind === "income" ? "text-emerald-600 dark:text-emerald-400" : kind === "expense" ? "text-red-600 dark:text-red-400" : "";
  const sign = kind === "income" ? "+" : kind === "expense" ? "−" : "";
  return <span className={`tabular-nums ${color} ${className}`}>{sign}{new Intl.NumberFormat("id-ID").format(Math.abs(value)).replace(/^/, "Rp ")}</span>;
}
