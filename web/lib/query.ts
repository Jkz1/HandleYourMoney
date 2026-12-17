import { QueryClient } from "@tanstack/react-query";

/**
 * Cache data API bersama. Data dianggap segar 30 detik: bolak-balik antar halaman
 * langsung memakai cache, lalu disegarkan di latar belakang bila sudah basi.
 * Setelah operasi tulis apa pun (lihat api.ts) seluruh cache ditandai kedaluwarsa.
 */
export const queryClient = new QueryClient({
  defaultOptions: {
    queries: { staleTime: 30_000, gcTime: 5 * 60_000, retry: false, refetchOnWindowFocus: true },
  },
});
