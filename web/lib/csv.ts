/** Parser CSV sederhana (mendukung tanda kutip, koma/titik-koma sebagai pemisah). */
export function parseCSV(text: string): string[][] {
  text = text.replace(/^﻿/, "");
  const first = text.split(/\r?\n/, 1)[0] || "";
  const sep = (first.match(/;/g)?.length || 0) > (first.match(/,/g)?.length || 0) ? ";" : ",";
  const rows: string[][] = [];
  let row: string[] = [], cur = "", q = false;
  for (let i = 0; i < text.length; i++) {
    const c = text[i];
    if (q) {
      if (c === '"') { if (text[i + 1] === '"') { cur += '"'; i++; } else q = false; }
      else cur += c;
    } else if (c === '"') q = true;
    else if (c === sep) { row.push(cur); cur = ""; }
    else if (c === "\n" || c === "\r") {
      if (c === "\r" && text[i + 1] === "\n") i++;
      row.push(cur); cur = "";
      if (row.some((x) => x.trim() !== "")) rows.push(row);
      row = [];
    } else cur += c;
  }
  row.push(cur);
  if (row.some((x) => x.trim() !== "")) rows.push(row);
  return rows;
}

/** "Rp 1.500.000", "1,500,000.00", "-25000" → angka bulat (rupiah). */
export function parseAmount(s: string): number {
  let t = s.trim().replace(/rp\.?/gi, "").replace(/\s/g, "");
  const neg = t.startsWith("-") || (t.startsWith("(") && t.endsWith(")"));
  t = t.replace(/[^\d.,]/g, "");
  t = t.replace(/[.,]\d{1,2}$/, ""); // buang desimal di ujung
  const n = Number(t.replace(/\D/g, ""));
  return neg ? -n : n;
}

const ALIASES: Record<string, string[]> = {
  date: ["tanggal", "date", "tgl"],
  kind: ["jenis", "kind", "type", "tipe"],
  amount: ["jumlah", "amount", "nominal", "nilai"],
  account: ["akun", "account", "dompet", "rekening"],
  to_account: ["akun_tujuan", "to_account", "tujuan"],
  category: ["kategori", "category"],
  note: ["catatan", "note", "keterangan", "deskripsi", "description"],
  tags: ["tag", "tags", "label"],
};

export interface ImportRow { date: string; kind: string; amount: number; account: string; to_account: string; category: string; note: string; tags: string }

export function mapCSV(rows: string[][], defaultAccount: string): { rows: ImportRow[]; errors: string[] } {
  if (rows.length < 2) return { rows: [], errors: ["File kosong atau hanya berisi header"] };
  const head = rows[0].map((h) => h.trim().toLowerCase().replace(/\s+/g, "_"));
  const idx: Record<string, number> = {};
  for (const [k, names] of Object.entries(ALIASES)) idx[k] = head.findIndex((h) => names.includes(h));
  const errors: string[] = [];
  if (idx.date < 0) errors.push("Kolom tanggal tidak ditemukan");
  if (idx.amount < 0) errors.push("Kolom jumlah tidak ditemukan");
  if (errors.length) return { rows: [], errors };
  const get = (r: string[], k: string) => (idx[k] >= 0 ? (r[idx[k]] || "").trim() : "");
  const out: ImportRow[] = [];
  rows.slice(1).forEach((r, i) => {
    let amount = parseAmount(get(r, "amount"));
    let kind = get(r, "kind");
    if (!kind) kind = amount < 0 ? "expense" : "income";
    amount = Math.abs(amount);
    if (!amount) { errors.push(`Baris ${i + 2}: jumlah kosong/0`); return; }
    out.push({ date: get(r, "date"), kind, amount, account: get(r, "account") || defaultAccount, to_account: get(r, "to_account"), category: get(r, "category"), note: get(r, "note"), tags: get(r, "tags") });
  });
  return { rows: out, errors };
}
