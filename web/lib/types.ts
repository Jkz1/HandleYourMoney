export type Kind = "income" | "expense" | "transfer";

export interface User { id: number; email: string; name: string }

export interface Account {
  id: number; name: string; type: string; color: string; initial_balance: number;
  archived: boolean; balance: number; tx_count: number;
}
export interface Category { id: number; name: string; kind: "income" | "expense"; color: string; icon: string; tx_count: number }

export interface Tx {
  id: number; kind: Kind; amount: number; date: string; note: string; tags: string[];
  account_id: number; account_name: string; to_account_id: number | null; to_account_name: string | null;
  category_id: number | null; category_name: string | null; category_color: string | null; category_icon: string | null;
  recurring_id: number | null;
}
export interface TxList { items: Tx[]; total: number; sum_income: number; sum_expense: number; page: number; limit: number }

export interface Budget { id: number; category_id: number; category_name: string; category_color: string; category_icon: string; amount: number; spent: number }
export interface Budgets { period: string; items: Budget[]; total_budget: number; total_spent: number; unbudgeted_spent: number }

export interface Recurring {
  id: number; kind: Kind; amount: number; account_id: number; account_name: string; to_account_id: number | null;
  category_id: number | null; category_name: string | null; category_icon: string | null; note: string;
  frequency: "daily" | "weekly" | "monthly" | "yearly"; interval_n: number; start_date: string; next_date: string;
  end_date: string | null; auto_post: boolean; active: boolean;
}

export interface Goal { id: number; name: string; target_amount: number; deadline: string | null; color: string; icon: string; note: string; saved: number }
export interface Debt { id: number; kind: "debt" | "receivable"; person: string; principal: number; date: string; due_date: string | null; note: string; paid: number }
export interface Entry { id: number; amount: number; date: string; note: string }

export interface CatTotal { category_id: number | null; name: string; color: string; icon: string; total: number; count: number }
export interface FlowPoint { period: string; income: number; expense: number }
export interface NetPoint { period: string; balance: number }

export interface Dashboard {
  month: string; today: string; net_worth: number; accounts: Account[];
  income: number; expense: number; prev_income: number; prev_expense: number;
  categories: CatTotal[]; cashflow: FlowPoint[]; daily: FlowPoint[]; budgets: Budgets;
  upcoming: Recurring[]; recent: Tx[]; goals: Goal[]; debt_total: number; receivable_total: number;
}
