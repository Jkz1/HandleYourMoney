"use client";
import { createContext, ReactNode, useCallback, useContext, useEffect, useState } from "react";
import { api } from "@/lib/api";
import { Account, Category, User } from "@/lib/types";

interface Master {
  user: User;
  accounts: Account[];
  categories: Category[];
  reload: () => Promise<void>;
  setUser: (u: User) => void;
}
const Ctx = createContext<Master | null>(null);
export const useMaster = () => {
  const c = useContext(Ctx);
  if (!c) throw new Error("useMaster di luar provider");
  return c;
};

export function MasterProvider({ user: initial, children }: { user: User; children: ReactNode }) {
  const [user, setUser] = useState(initial);
  const [accounts, setAccounts] = useState<Account[]>([]);
  const [categories, setCategories] = useState<Category[]>([]);
  const reload = useCallback(async () => {
    const [a, c] = await Promise.all([api<Account[]>("/accounts"), api<Category[]>("/categories")]);
    setAccounts(a);
    setCategories(c);
  }, []);
  useEffect(() => { reload().catch(() => {}); }, [reload]);
  return <Ctx.Provider value={{ user, accounts, categories, reload, setUser }}>{children}</Ctx.Provider>;
}
