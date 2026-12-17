import { Skeleton } from "@/components/ui/skeleton";
import { Card } from "@/components/ui/card";

/** Tampil seketika saat berpindah halaman, selagi kode halaman dimuat. Bentuknya meniru isi halaman agar tidak melompat. */
export default function Loading() {
  return (
    <div role="status" aria-label="Memuat halaman">
      <div className="dbl mb-6 pb-3"><Skeleton className="h-9 w-48" /></div>
      <div className="mb-4 grid grid-cols-2 gap-3 lg:grid-cols-4">
        {[0, 1, 2, 3].map((i) => <Card key={i}><Skeleton className="mb-2 h-3 w-16" /><Skeleton className="h-5 w-28" /></Card>)}
      </div>
      <Card><Skeleton className="h-64 w-full" /></Card>
    </div>
  );
}
