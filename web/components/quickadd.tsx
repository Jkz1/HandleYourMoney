"use client";
import { useState } from "react";
import { TxModal } from "./txmodal";

/** Tombol tambah transaksi; memberi sinyal lewat event "tx-changed" agar halaman memuat ulang. */
export function QuickAdd({ fab }: { fab?: boolean }) {
  const [open, setOpen] = useState(false);
  return (
    <>
      <button onClick={() => setOpen(true)} aria-label="Tambah transaksi"
        className={fab ? "-mt-6 flex h-14 w-14 items-center justify-center rounded-full bg-brand-600 text-2xl text-white shadow-lg" : "flex h-14 w-14 items-center justify-center rounded-full bg-brand-600 text-3xl text-white shadow-lg transition hover:bg-brand-700"}>
        +
      </button>
      {open && <TxModal onClose={() => setOpen(false)} onSaved={() => window.dispatchEvent(new Event("tx-changed"))} />}
    </>
  );
}
