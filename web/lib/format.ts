const nf = new Intl.NumberFormat("id-ID", { maximumFractionDigits: 0 });

export const num = (n: number) => nf.format(n);
export const rupiah = (n: number) => (n < 0 ? "-Rp " : "Rp ") + nf.format(Math.abs(n));

export function compact(n: number) {
  const a = Math.abs(n), s = n < 0 ? "-" : "";
  if (a >= 1e12) return s + (a / 1e12).toFixed(1).replace(".", ",").replace(",0", "") + " T";
  if (a >= 1e9) return s + (a / 1e9).toFixed(1).replace(".", ",").replace(",0", "") + " M";
  if (a >= 1e6) return s + (a / 1e6).toFixed(1).replace(".", ",").replace(",0", "") + " jt";
  if (a >= 1e3) return s + (a / 1e3).toFixed(0) + " rb";
  return s + a;
}

const pad = (n: number) => String(n).padStart(2, "0");
export const ymd = (d: Date) => `${d.getFullYear()}-${pad(d.getMonth() + 1)}-${pad(d.getDate())}`;
export const todayStr = () => ymd(new Date());
export const monthStr = (d = new Date()) => `${d.getFullYear()}-${pad(d.getMonth() + 1)}`;

export function shiftMonth(m: string, delta: number) {
  const [y, mo] = m.split("-").map(Number);
  return monthStr(new Date(y, mo - 1 + delta, 1));
}
export function monthBounds(m: string) {
  const [y, mo] = m.split("-").map(Number);
  return { from: ymd(new Date(y, mo - 1, 1)), to: ymd(new Date(y, mo, 0)) };
}

const BULAN = ["Januari", "Februari", "Maret", "April", "Mei", "Juni", "Juli", "Agustus", "September", "Oktober", "November", "Desember"];
export const monthLabel = (m: string, short = false) => {
  const [y, mo] = m.split("-").map(Number);
  const name = BULAN[mo - 1];
  return short ? `${name.slice(0, 3)} ${String(y).slice(2)}` : `${name} ${y}`;
};
export function fmtDate(s: string | null | undefined, withYear = true) {
  if (!s) return "";
  const [y, m, d] = s.slice(0, 10).split("-").map(Number);
  return `${d} ${BULAN[m - 1].slice(0, 3)}${withYear ? " " + y : ""}`;
}
export function daysUntil(s: string, today = todayStr()) {
  const a = new Date(s + "T00:00:00Z").getTime(), b = new Date(today + "T00:00:00Z").getTime();
  return Math.round((a - b) / 86400000);
}
export function relativeDay(s: string, today = todayStr()) {
  const d = daysUntil(s, today);
  if (d === 0) return "hari ini";
  if (d === 1) return "besok";
  if (d === -1) return "kemarin";
  if (d > 0) return `${d} hari lagi`;
  return `terlambat ${-d} hari`;
}

export const ACCOUNT_TYPES: Record<string, string> = {
  cash: "Tunai", bank: "Rekening Bank", ewallet: "E-Wallet", credit: "Kartu Kredit", investment: "Investasi", other: "Lainnya",
};
export const FREQ: Record<string, string> = { daily: "hari", weekly: "minggu", monthly: "bulan", yearly: "tahun" };
export const KIND_LABEL: Record<string, string> = { income: "Pemasukan", expense: "Pengeluaran", transfer: "Transfer" };

export const COLORS = ["#2fcf7a", "#1fa35c", "#0f7a43", "#8a8a8a", "#b0b0b0", "#6e6e6e", "#e5484d", "#e5a50a", "#f97316", "#4c8bf5", "#14b8a6", "#c084fc"];
export const EMOJIS = ["🍔", "☕", "🛒", "🚗", "⛽", "🏠", "💡", "📱", "🎬", "🎮", "✈️", "🏥", "💊", "🎓", "👶", "🐶", "🎁", "💼", "💰", "📈", "🏪", "💳", "🛡️", "🤲", "🎯", "👕", "💇", "🔧", "📦", "🎉"];
