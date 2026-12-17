"use client";
import { keepPreviousData, useQuery, useQueryClient } from "@tanstack/react-query";
import { useCallback } from "react";
import { api } from "./api";

/**
 * Ambil data dari API lewat cache TanStack Query (kunci = path).
 * API sama seperti sebelumnya: data, error, loading, reload, setData.
 * `loading` bernilai true selama pengambilan berlangsung (termasuk penyegaran latar belakang);
 * data lama tetap tampil selama itu.
 */
export function useFetch<T>(path: string | null) {
  const qc = useQueryClient();
  const q = useQuery<T>({
    queryKey: ["api", path],
    queryFn: () => api<T>(path as string),
    enabled: path !== null,
    placeholderData: keepPreviousData,
  });
  const reload = useCallback(async () => { await q.refetch(); }, [q.refetch]); // eslint-disable-line react-hooks/exhaustive-deps
  const setData = useCallback(
    (v: T | null | ((p: T | null) => T | null)) => {
      qc.setQueryData<T | null>(["api", path], (old) => (typeof v === "function" ? (v as (p: T | null) => T | null)(old ?? null) : v));
    },
    [qc, path],
  );
  return {
    data: (q.data ?? null) as T | null,
    error: q.error ? (q.error as Error).message || "Gagal memuat data" : "",
    loading: path !== null && q.isFetching,
    reload,
    setData,
  };
}
