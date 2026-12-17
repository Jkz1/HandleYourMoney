"use client";
import { Area, AreaChart, Bar, BarChart, CartesianGrid, Cell, Legend, Line, LineChart, Pie, PieChart, ResponsiveContainer, Tooltip, XAxis, YAxis } from "recharts";
import { CatTotal, FlowPoint, NetPoint } from "@/lib/types";
import { compact, fmtDate, monthLabel, rupiah } from "@/lib/format";

const INCOME = "var(--chart-income)", EXPENSE = "var(--chart-expense)", AXIS = "currentColor", NET = "var(--foreground)";
const tip = {
  contentStyle: { borderRadius: 6, border: "1px solid var(--tip-line)", background: "var(--tip-bg)", color: "var(--tip-fg)", fontSize: 12 },
  labelStyle: { color: "var(--tip-fg)", fontWeight: 600 },
  itemStyle: { color: "var(--tip-fg)" },
  formatter: (v: any) => rupiah(Number(v)),
};

export function Donut({ data }: { data: CatTotal[] }) {
  const total = data.reduce((s, d) => s + d.total, 0);
  return (
    <div className="@container">
    <div className="flex flex-col items-center gap-4 @md:flex-row">
      <div className="relative h-44 w-44 shrink-0">
        <ResponsiveContainer>
          <PieChart>
            <Pie data={data} dataKey="total" nameKey="name" startAngle={90} endAngle={-270} isAnimationActive={false} innerRadius={50} outerRadius={78} paddingAngle={data.length > 1 ? 2 : 0} stroke="none">
              {data.map((d, i) => <Cell key={i} fill={d.color} />)}
            </Pie>
            <Tooltip {...tip} />
          </PieChart>
        </ResponsiveContainer>
        <div className="pointer-events-none absolute inset-0 flex flex-col items-center justify-center text-center">
          <div className="text-[11px] muted">Total</div>
          <div className="num text-base font-extrabold">{compact(total)}</div>
        </div>
      </div>
      <ul className="w-full min-w-0 flex-1 space-y-1.5 text-sm">
        {data.slice(0, 8).map((d, i) => (
          <li key={i} className="flex items-center gap-2">
            <span className="h-3 w-3 shrink-0 rounded-sm" style={{ background: d.color }} />
            <span className="min-w-0 flex-1 truncate">{d.icon} {d.name}</span>
            <span className="tabular-nums muted">{total ? Math.round((d.total / total) * 100) : 0}%</span>
            <span className="shrink-0 whitespace-nowrap text-right tabular-nums">{rupiah(d.total)}</span>
          </li>
        ))}
        {data.length > 8 && <li className="text-xs muted">+{data.length - 8} kategori lainnya</li>}
      </ul>
    </div>
    </div>
  );
}

export function FlowBars({ data, daily }: { data: FlowPoint[]; daily?: boolean }) {
  const rows = data.map((d) => ({ ...d, label: daily ? fmtDate(d.period, false) : monthLabel(d.period, true) }));
  return (
    <div className="h-64 w-full text-slate-500 dark:text-slate-400">
      <ResponsiveContainer>
        <BarChart data={rows} margin={{ left: 0, right: 8, top: 8 }}>
          <CartesianGrid strokeDasharray="2 4" stroke={AXIS} strokeOpacity={0.3} vertical={false} />
          <XAxis dataKey="label" tick={{ fontSize: 11, fill: AXIS }} tickLine={false} axisLine={false} interval="preserveStartEnd" />
          <YAxis tickFormatter={compact} tick={{ fontSize: 11, fill: AXIS }} tickLine={false} axisLine={false} width={48} />
          <Tooltip {...tip} cursor={{ fill: "rgba(122,110,85,0.15)" }} />
          <Legend wrapperStyle={{ fontSize: 12 }} iconType="square" />
          <Bar isAnimationActive={false} dataKey="income" name="Pemasukan" fill={INCOME} radius={[4, 4, 0, 0]} />
          <Bar isAnimationActive={false} dataKey="expense" name="Pengeluaran" fill={EXPENSE} radius={[4, 4, 0, 0]} />
        </BarChart>
      </ResponsiveContainer>
    </div>
  );
}

export function DailyArea({ data }: { data: FlowPoint[] }) {
  const rows = data.map((d) => ({ ...d, label: String(Number(d.period.slice(8, 10))) }));
  return (
    <div className="h-48 w-full text-slate-500 dark:text-slate-400">
      <ResponsiveContainer>
        <AreaChart data={rows} margin={{ left: 0, right: 8, top: 8 }}>
          <defs>
            <linearGradient id="gexp" x1="0" y1="0" x2="0" y2="1">
              <stop offset="0%" stopColor={EXPENSE} stopOpacity={0.35} />
              <stop offset="100%" stopColor={EXPENSE} stopOpacity={0} />
            </linearGradient>
          </defs>
          <CartesianGrid strokeDasharray="2 4" stroke={AXIS} strokeOpacity={0.3} vertical={false} />
          <XAxis dataKey="label" tick={{ fontSize: 11, fill: AXIS }} tickLine={false} axisLine={false} interval="preserveStartEnd" />
          <YAxis tickFormatter={compact} tick={{ fontSize: 11, fill: AXIS }} tickLine={false} axisLine={false} width={48} />
          <Tooltip {...tip} labelFormatter={(l) => `Tanggal ${l}`} />
          <Area isAnimationActive={false} type="monotone" dataKey="expense" name="Pengeluaran" stroke={EXPENSE} fill="url(#gexp)" strokeWidth={2} />
        </AreaChart>
      </ResponsiveContainer>
    </div>
  );
}

export function NetLine({ data }: { data: NetPoint[] }) {
  const rows = data.map((d) => ({ ...d, label: monthLabel(d.period, true) }));
  return (
    <div className="h-56 w-full text-slate-500 dark:text-slate-400">
      <ResponsiveContainer>
        <LineChart data={rows} margin={{ left: 0, right: 8, top: 8 }}>
          <CartesianGrid strokeDasharray="2 4" stroke={AXIS} strokeOpacity={0.3} vertical={false} />
          <XAxis dataKey="label" tick={{ fontSize: 11, fill: AXIS }} tickLine={false} axisLine={false} />
          <YAxis tickFormatter={compact} tick={{ fontSize: 11, fill: AXIS }} tickLine={false} axisLine={false} width={52} domain={["auto", "auto"]} />
          <Tooltip {...tip} />
          <Line isAnimationActive={false} type="monotone" dataKey="balance" name="Kekayaan bersih" stroke={NET} strokeWidth={2.5} dot={{ r: 3 }} />
        </LineChart>
      </ResponsiveContainer>
    </div>
  );
}
