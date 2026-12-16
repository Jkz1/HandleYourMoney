"use client";
import { createContext, ReactNode, useCallback, useContext, useEffect, useId, useRef, useState } from "react";
import { monthLabel, shiftMonth } from "@/lib/format";

// ---------- Wordmark ----------
/** Wordmark dari tipografi: "my" miring, "Finance" tegak, dengan garis ganda akuntan di bawahnya (motif identitas). */
export function Wordmark({ className = "" }: { className?: string }) {
  return (
    <span className={`inline-block text-xl leading-none tracking-tight ${className}`} style={{ fontFamily: "var(--font-display)" }}>
      <i className="font-normal">my</i><b className="font-extrabold">Finance</b>
      <span aria-hidden className="mt-1 block h-[5px] border-y border-current opacity-60" />
    </span>
  );
}

// ---------- Toast ----------
interface ToastCtx { toast: (msg: string, type?: "ok" | "err") => void }
const ToastContext = createContext<ToastCtx>({ toast: () => {} });
export const useToast = () => useContext(ToastContext);

export function ToastProvider({ children }: { children: ReactNode }) {
  const [items, setItems] = useState<{ id: number; msg: string; type: "ok" | "err" }[]>([]);
  const toast = useCallback((msg: string, type: "ok" | "err" = "ok") => {
    const id = Date.now() + Math.random();
    setItems((s) => [...s, { id, msg, type }]);
    setTimeout(() => setItems((s) => s.filter((x) => x.id !== id)), 4000);
  }, []);
  return (
    <ToastContext.Provider value={{ toast }}>
      {children}
      <div className="pointer-events-none fixed inset-x-0 bottom-20 z-[100] flex flex-col items-center gap-2 px-4 md:bottom-6" aria-live="polite">
        {items.map((t) => (
          <div key={t.id} className={`pointer-events-auto max-w-md rounded-md px-4 py-2 text-sm text-white shadow-lg ${t.type === "ok" ? "bg-slate-800 dark:bg-slate-700" : "bg-red-600"}`}>
            {t.msg}
          </div>
        ))}
      </div>
    </ToastContext.Provider>
  );
}

// ---------- Modal ----------
export function Modal({ title, onClose, children, wide }: { title: string; onClose: () => void; children: ReactNode; wide?: boolean }) {
  const ref = useRef<HTMLDivElement>(null);
  const titleId = useId();
  useEffect(() => {
    const prev = document.activeElement as HTMLElement | null;
    const onKey = (e: KeyboardEvent) => { if (e.key === "Escape") onClose(); };
    document.addEventListener("keydown", onKey);
    document.body.style.overflow = "hidden";
    ref.current?.querySelector<HTMLElement>("input,select,textarea,button")?.focus();
    return () => {
      document.removeEventListener("keydown", onKey);
      document.body.style.overflow = "";
      prev?.focus?.();
    };
    // eslint-disable-next-line react-hooks/exhaustive-deps
  }, []);
  return (
    <div className="fixed inset-0 z-50 flex items-end justify-center bg-black/50 p-0 sm:items-center sm:p-4" onMouseDown={(e) => { if (e.target === e.currentTarget) onClose(); }}>
      <div ref={ref} role="dialog" aria-modal="true" aria-labelledby={titleId}
        className={`max-h-[92vh] w-full overflow-y-auto rounded-t-lg bg-white p-5 shadow-xl dark:bg-slate-900 sm:rounded-lg ${wide ? "sm:max-w-2xl" : "sm:max-w-md"}`}>
        <div className="mb-4 flex items-center justify-between">
          <h2 id={titleId} className="text-xl font-bold">{title}</h2>
          <button className="btn btn-ghost btn-sm" onClick={onClose} aria-label="Tutup">✕</button>
        </div>
        {children}
      </div>
    </div>
  );
}

// ---------- Confirm ----------
export function ConfirmModal({ title, message, confirmLabel = "Hapus", onConfirm, onClose }: {
  title: string; message: ReactNode; confirmLabel?: string; onConfirm: () => Promise<void> | void; onClose: () => void;
}) {
  const [busy, setBusy] = useState(false);
  return (
    <Modal title={title} onClose={onClose}>
      <div className="mb-5 text-sm text-slate-600 dark:text-slate-300">{message}</div>
      <div className="flex justify-end gap-2">
        <button className="btn" onClick={onClose}>Batal</button>
        <button className="btn btn-danger" disabled={busy} onClick={async () => { setBusy(true); try { await onConfirm(); } finally { setBusy(false); } }}>
          {busy ? "Memproses…" : confirmLabel}
        </button>
      </div>
    </Modal>
  );
}

// ---------- Form ----------
export function Field({ label, children, hint }: { label: string; children: ReactNode; hint?: string }) {
  return (
    <label className="mb-3 block">
      <span className="label">{label}</span>
      {children}
      {hint && <span className="mt-1 block text-xs muted">{hint}</span>}
    </label>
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
      <input className="input pl-9 text-right tabular-nums" inputMode="numeric" value={text} {...rest}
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

export function Empty({ icon = "📭", title, children }: { icon?: string; title: string; children?: ReactNode }) {
  return (
    <div className="flex flex-col items-center justify-center px-4 py-12 text-center">
      <div className="mb-2 text-3xl opacity-60 grayscale" aria-hidden>{icon}</div>
      <div className="font-medium">{title}</div>
      {children && <div className="mt-1 text-sm muted">{children}</div>}
    </div>
  );
}

export function Loading() {
  return <div className="py-12 text-center italic muted" role="status" style={{ fontFamily: "var(--font-display)" }}>Memuat catatan…</div>;
}

export function ErrorBox({ error, retry }: { error: string; retry?: () => void }) {
  return (
    <div className="card text-center" role="alert">
      <div className="mb-2 text-red-600 dark:text-red-400">{error}</div>
      {retry && <button className="btn btn-sm" onClick={retry}>Coba lagi</button>}
    </div>
  );
}

export function Progress({ value, max, color, warn = true }: { value: number; max: number; color?: string; warn?: boolean }) {
  const pct = max > 0 ? Math.min(100, (value / max) * 100) : 0;
  const over = max > 0 && value > max;
  const bg = warn ? (over ? "#c2452d" : pct >= 80 ? "#c9a227" : color || "#3e8f69") : color || "#3e8f69";
  return (
    <div className="h-2 w-full overflow-hidden rounded-sm bg-slate-200 dark:bg-slate-700" role="progressbar" aria-valuenow={Math.round(pct)} aria-valuemin={0} aria-valuemax={100}>
      <div className="h-full rounded-sm transition-all" style={{ width: `${pct}%`, background: bg }} />
    </div>
  );
}

export function MonthNav({ month, onChange }: { month: string; onChange: (m: string) => void }) {
  return (
    <div className="flex items-center gap-1">
      <button className="btn btn-sm" onClick={() => onChange(shiftMonth(month, -1))} aria-label="Bulan sebelumnya">‹</button>
      <div className="relative">
        <div className="input pointer-events-none w-40 py-1.5 text-center font-medium" style={{ fontFamily: "var(--font-display)" }}>{monthLabel(month)}</div>
        <input type="month" value={month} aria-label={`Pilih bulan, saat ini ${monthLabel(month)}`}
          className="absolute inset-0 h-full w-full cursor-pointer opacity-0"
          onClick={(e) => (e.currentTarget as HTMLInputElement).showPicker?.()}
          onChange={(e) => e.target.value && onChange(e.target.value)} />
      </div>
      <button className="btn btn-sm" onClick={() => onChange(shiftMonth(month, 1))} aria-label="Bulan berikutnya">›</button>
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
