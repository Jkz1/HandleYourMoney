"use client";
import { useCallback, useEffect, useRef, useState } from "react";
import { api } from "./api";

/** Ambil data dari API; muat ulang otomatis saat path berubah. */
export function useFetch<T>(path: string | null) {
  const [data, setData] = useState<T | null>(null);
  const [error, setError] = useState<string>("");
  const [loading, setLoading] = useState(true);
  const seq = useRef(0);

  const load = useCallback(async () => {
    if (path === null) return;
    const my = ++seq.current;
    setLoading(true);
    try {
      const d = await api<T>(path);
      if (my === seq.current) { setData(d); setError(""); }
    } catch (e: any) {
      if (my === seq.current) setError(e.message || "Gagal memuat data");
    } finally {
      if (my === seq.current) setLoading(false);
    }
  }, [path]);

  useEffect(() => { load(); }, [load]);
  return { data, error, loading, reload: load, setData };
}
