import { api, qs } from "./api";
import { queryClient } from "./query";
import { monthBounds, monthStr, shiftMonth } from "./format";

/** Path bawaan halaman Laporan (6 bulan, pengeluaran). Dipakai halaman dan prefetch agar kunci cache sama. */
export function reportsDefaultPaths() {
  const cur = monthStr();
  const from = monthBounds(shiftMonth(cur, -5)).from;
  const to = monthBounds(cur).to;
  return [
    `/reports/cashflow${qs({ from, to, group: "month" })}`,
    `/reports/categories${qs({ from, to, kind: "expense" })}`,
    `/reports/top-expenses${qs({ from, to })}`,
    "/reports/networth?months=12",
  ];
}

const PATHS: Record<string, () => string[]> = {
  "/reports": reportsDefaultPaths,
  "/": () => [`/dashboard?month=${monthStr()}`],
};

/** Muat data halaman lebih dulu (saat kursor/fokus di tautan menu) supaya saat diklik sudah ada di cache. */
export function prefetchPage(href: string) {
  for (const path of PATHS[href]?.() ?? []) {
    queryClient.prefetchQuery({ queryKey: ["api", path], queryFn: () => api(path) }).catch(() => {});
  }
}
