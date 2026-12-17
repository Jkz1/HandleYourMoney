"use client";
import { Tx } from "@/lib/types";
import { Amount } from "./common";
import { fmtDate } from "@/lib/format";
import { ArrowLeftRight, Tag } from "lucide-react";

export function TxItem({ tx, onClick }: { tx: Tx; onClick?: () => void }) {
  const title = tx.kind === "transfer" ? `Transfer ${tx.account_name} → ${tx.to_account_name}` : tx.note || tx.category_name || "Tanpa kategori";
  const sub = tx.kind === "transfer" ? tx.note : [tx.category_name, tx.account_name].filter(Boolean).join(" · ");
  const Tag = onClick ? "button" : "div";
  return (
    <Tag onClick={onClick} className="flex w-full items-center gap-3 py-2 text-left text-sm">
      <span className="flex h-9 w-9 shrink-0 items-center justify-center rounded-md text-lg" style={{ background: (tx.category_color || "#8a8a90") + "26" }}>
        {tx.kind === "transfer" ? <ArrowLeftRight className="size-4 text-muted-foreground" aria-hidden /> : tx.category_icon ? tx.category_icon : <Tag className="size-4 text-muted-foreground" aria-hidden />}
      </span>
      <div className="min-w-0 flex-1">
        <div className="truncate font-medium">{title}</div>
        <div className="truncate text-xs muted">{fmtDate(tx.date)}{sub ? " · " + sub : ""}</div>
      </div>
      <Amount value={tx.amount} kind={tx.kind} className="whitespace-nowrap font-medium" />
    </Tag>
  );
}
