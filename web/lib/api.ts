import { queryClient } from "./query";

export class ApiError extends Error {
  status: number;
  constructor(status: number, message: string) {
    super(message);
    this.status = status;
  }
}

export async function api<T = unknown>(path: string, opts: { method?: string; body?: unknown } = {}): Promise<T> {
  const method = opts.method || (opts.body !== undefined ? "POST" : "GET");
  let res: Response;
  try {
    res = await fetch("/api" + path, {
      method,
      credentials: "same-origin",
      headers: opts.body !== undefined ? { "Content-Type": "application/json" } : undefined,
      body: opts.body !== undefined ? JSON.stringify(opts.body) : undefined,
    });
  } catch {
    throw new ApiError(0, "Tidak bisa terhubung ke server");
  }
  let data: any = null;
  try {
    data = await res.json();
  } catch {
    /* kosong */
  }
  if (!res.ok) {
    if (res.status === 401 && !path.startsWith("/auth/") && typeof window !== "undefined") {
      window.location.href = "/login";
    }
    throw new ApiError(res.status, data?.error || `Terjadi kesalahan (${res.status})`);
  }
  if (method !== "GET") {
    // Setelah tulis: login/logout/ganti profil membuang seluruh cache; selain itu cukup ditandai kedaluwarsa.
    if (path.startsWith("/auth/")) queryClient.clear();
    else queryClient.invalidateQueries({ queryKey: ["api"] });
  }
  return data as T;
}

export const qs = (params: Record<string, string | number | undefined | null>) => {
  const p = new URLSearchParams();
  for (const [k, v] of Object.entries(params)) if (v !== undefined && v !== null && v !== "") p.set(k, String(v));
  const s = p.toString();
  return s ? "?" + s : "";
};
