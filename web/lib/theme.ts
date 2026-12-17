// Palet tema yang bisa dipilih di Pengaturan. Nilai warna sebenarnya ada di app/globals.css (html[data-palette]).
// Swatch di sini hanya untuk pratinjau kartu pilihan: latar gelap, permukaan, dan aksen.
export type Palette = { id: string; name: string; note: string; swatch: [string, string, string] };

export const PALETTES: Palette[] = [
  { id: "malam", name: "Malam", note: "Hitam, aksen hijau", swatch: ["#0b0b0c", "#26262a", "#3ddc8f"] },
  { id: "samudra", name: "Samudra", note: "Hitam, aksen teal", swatch: ["#0a0b0e", "#16363c", "#5bc0be"] },
  { id: "senja", name: "Senja", note: "Hitam, aksen mawar", swatch: ["#0c0b0d", "#3b2c30", "#dcb7b0"] },
  { id: "hutan", name: "Hutan", note: "Hitam, aksen mint", swatch: ["#080a09", "#1f4a3b", "#b0e4cc"] },
];

export const DEFAULT_PALETTE = "malam";

export function applyPalette(id: string) {
  document.documentElement.setAttribute("data-palette", id);
  try { localStorage.setItem("palette", id); } catch { /* abaikan */ }
}
