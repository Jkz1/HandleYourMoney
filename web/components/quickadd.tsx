"use client";
import { useState } from "react";
import { Plus } from "lucide-react";
import { Button } from "@/components/ui/button";
import { TxModal } from "./txmodal";

/** Tombol tambah transaksi. Halaman memuat ulang sendiri karena api() menandai cache kedaluwarsa setelah tulis. */
export function QuickAdd({ fab }: { fab?: boolean }) {
  const [open, setOpen] = useState(false);
  return (
    <>
      <Button onClick={() => setOpen(true)} aria-label="Tambah transaksi" size="icon-lg"
        className={`size-14 rounded-full shadow-lg [&_svg:not([class*='size-'])]:size-6 ${fab ? "-mt-6" : ""}`}>
        <Plus />
      </Button>
      {open && <TxModal onClose={() => setOpen(false)} onSaved={() => {}} />}
    </>
  );
}
