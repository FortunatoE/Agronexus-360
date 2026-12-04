"use client";

import { clsx as cn } from "clsx";
import { ChevronDown, ChevronRight, X } from "lucide-react";
import { useMemo, useState } from "react";

// Calendário de aplicações em tabela mensal, no formato do calendário geral de
// entregas: cada linha é um material planejado (padrão) com o ativo; abrindo,
// aparecem os materiais em estoque que atendem esse material padrão.

export type MaterialCalendarStock = { name: string; amount: number; standard: number };
export type MaterialCalendarGroup = {
  key: string;
  material: string;
  active: string;
  /** Volume planejado (equivalente ao material padrão) por mês AAAA-MM. */
  planned: Record<string, number>;
  /** Estoque atual somado, em equivalente ao material padrão. */
  stock: number;
  stockMaterials: MaterialCalendarStock[];
};

const monthNames = ["jan", "fev", "mar", "abr", "mai", "jun", "jul", "ago", "set", "out", "nov", "dez"];
const volumeFormat = new Intl.NumberFormat("pt-BR", { maximumFractionDigits: 2 });
const identityColumn = "sticky left-0 z-10 w-48 min-w-48 max-w-48 border-r border-slate-200 bg-inherit px-2.5 py-2 text-left sm:w-72 sm:min-w-72 sm:max-w-72";
const volumeColumn = "min-w-19 whitespace-nowrap border-l border-slate-100 px-2 py-2 text-right";

const formatMonth = (month: string) => `${monthNames[Number(month.slice(5)) - 1]}/${month.slice(2, 4)}`;

function monthRange(start: string, end: string) {
  const cursor = new Date(`${start}-01T00:00:00Z`);
  const last = new Date(`${end}-01T00:00:00Z`);
  const months: string[] = [];
  while (cursor <= last && months.length < 60) {
    months.push(cursor.toISOString().slice(0, 7));
    cursor.setUTCMonth(cursor.getUTCMonth() + 1);
  }
  return months;
}

function addMonths(month: string, count: number) {
  const date = new Date(`${month}-01T00:00:00Z`);
  date.setUTCMonth(date.getUTCMonth() + count);
  return date.toISOString().slice(0, 7);
}

function Amount({ value, strong }: { value: number; strong?: boolean }) {
  if (!value) return <span className="font-normal text-slate-400">—</span>;
  return <span className={cn(strong && "font-semibold", value < 0 && "text-rose-700")}>{volumeFormat.format(value)}</span>;
}

export function ApplicationMaterialCalendar({ groups, missingDates }: { groups: MaterialCalendarGroup[]; missingDates: number }) {
  const plannedMonths = useMemo(() => [...new Set(groups.flatMap((group) => Object.keys(group.planned)))].sort(), [groups]);
  const now = new Date();
  const currentMonth = `${now.getFullYear()}-${String(now.getMonth() + 1).padStart(2, "0")}`;
  const [period, setPeriod] = useState<{ start: string; end: string } | null>(null);
  const start = period?.start ?? currentMonth;
  const end = period?.end ?? addMonths(currentMonth, 11);
  const [expanded, setExpanded] = useState<Record<string, boolean>>({});
  // Mês clicado no cabeçalho: mostra só os materiais com volume planejado nesse mês.
  const [onlyMonth, setOnlyMonth] = useState("");
  const options = monthRange(
    [plannedMonths[0] ?? currentMonth, start].sort()[0],
    [plannedMonths.at(-1) ?? end, end, addMonths(currentMonth, 11)].sort().at(-1) as string,
  );
  const months = useMemo(() => monthRange(start, end), [start, end]);
  const focusMonth = months.includes(onlyMonth) ? onlyMonth : "";
  const rows = useMemo(
    () =>
      groups
        .map((group) => {
          const monthly = months.map((month) => group.planned[month] ?? 0);
          const total = monthly.reduce((sum, value) => sum + value, 0);
          return { group, monthly, total, balance: group.stock - total };
        })
        .filter((row) => row.total > 0 && (!focusMonth || (row.group.planned[focusMonth] ?? 0) > 0))
        .sort((a, b) => a.group.material.localeCompare(b.group.material, "pt-BR")),
    [groups, months, focusMonth],
  );
  const updatePeriod = (field: "start" | "end", value: string) =>
    setPeriod(field === "start" ? { start: value, end: value > end ? value : end } : { start: value < start ? value : start, end: value });

  return (
    <section aria-labelledby="application-material-calendar" className="min-w-0 space-y-3">
      <div className="flex flex-wrap items-end justify-between gap-3">
        <div>
          <h3 className="text-base font-bold" id="application-material-calendar">Calendário de aplicações por material</h3>
          <p className="text-xs text-slate-500">Volume planejado por mês da aplicação, em equivalente ao material padrão. Abra a linha para ver os materiais em estoque que atendem o material padrão. Clique em um mês para ver só os materiais aplicados nele.</p>
          {focusMonth ? (
            <button className="mt-2 inline-flex min-h-8 items-center gap-1.5 rounded-full border border-emerald-600 bg-emerald-50 px-3 text-xs font-semibold text-emerald-900 hover:bg-emerald-100" onClick={() => setOnlyMonth("")} type="button">
              Só com aplicação em {formatMonth(focusMonth)} · {rows.length} material(is)
              <X aria-label="Mostrar todos os meses" className="size-3.5" />
            </button>
          ) : null}
        </div>
        <div aria-label="Período" className="flex flex-wrap gap-2" role="group">
          {([["start", "De", start], ["end", "Até", end]] as const).map(([field, label, value]) => (
            <label className="grid gap-1 text-xs font-semibold text-slate-600" key={field}>
              {label}
              <select className="rounded-lg border border-slate-200 bg-white px-2 py-1.5 text-xs font-normal" onChange={(event) => updatePeriod(field, event.target.value)} value={value}>
                {options.map((month) => <option key={month} value={month}>{formatMonth(month)}</option>)}
              </select>
            </label>
          ))}
        </div>
      </div>
      <div aria-label="Volumes planejados por mês" className="max-h-[65vh] overflow-auto rounded-xl border border-slate-200" role="region" tabIndex={0}>
        <table className="w-max min-w-full border-separate border-spacing-0 text-xs">
          <thead className="sticky top-0 z-20 bg-slate-50 text-slate-700">
            <tr className="bg-slate-50">
              <th className={identityColumn} scope="col">Material planejado (padrão) - Ativo / material em estoque</th>
              <th className={cn(volumeColumn, "border-r border-r-slate-200")} scope="col">Estoque atual</th>
              {months.map((month) => {
                const active = month === focusMonth;
                return (
                  <th className={cn(volumeColumn, "p-0", active && "bg-emerald-100")} key={month} scope="col">
                    <button
                      aria-pressed={active}
                      className={cn("flex min-h-9 w-full items-center justify-end gap-1 px-2 py-2 hover:bg-emerald-50 hover:text-emerald-900", active && "font-bold text-emerald-900 underline decoration-2 underline-offset-4")}
                      onClick={() => setOnlyMonth(active ? "" : month)}
                      title={active ? "Mostrar todos os materiais" : `Mostrar só materiais com aplicação em ${formatMonth(month)}`}
                      type="button"
                    >
                      {formatMonth(month)}
                    </button>
                  </th>
                );
              })}
              <th className={cn(volumeColumn, "border-l-slate-200")} scope="col">Total do período</th>
              <th className={volumeColumn} scope="col">Saldo após período</th>
            </tr>
          </thead>
          {rows.map(({ group, monthly, total, balance }) => {
            const open = expanded[group.key] ?? false;
            const label = group.active ? `${group.material} - ${group.active}` : group.material;
            return (
              <tbody className="bg-white" key={group.key}>
                <tr className="bg-slate-50 font-semibold text-slate-900 [&>td]:border-t [&>th]:border-t">
                  <th className={identityColumn} scope="rowgroup">
                    <button aria-expanded={open} className="flex w-full items-start gap-1 text-left hover:underline" onClick={() => setExpanded((current) => ({ ...current, [group.key]: !open }))} type="button">
                      {open ? <ChevronDown aria-hidden="true" className="size-4 shrink-0" /> : <ChevronRight aria-hidden="true" className="size-4 shrink-0" />}
                      <span className="min-w-0 wrap-anywhere">{label}</span>
                    </button>
                  </th>
                  <td className={cn(volumeColumn, "border-r border-r-slate-200")}><Amount value={group.stock} strong /></td>
                  {monthly.map((value, index) => <td className={cn(volumeColumn, value && "bg-emerald-50 text-emerald-900", months[index] === focusMonth && "bg-emerald-100")} key={months[index]}><Amount value={value} strong /></td>)}
                  <td className={cn(volumeColumn, "border-l-slate-200")}><Amount value={total} strong /></td>
                  <td className={volumeColumn}><Amount value={balance} strong /></td>
                </tr>
                {open ? (
                  group.stockMaterials.length ? (
                    group.stockMaterials.map((item) => (
                      <tr className="bg-white text-slate-700 [&>td]:border-t [&>th]:border-t" key={item.name}>
                        <th className={cn(identityColumn, "pl-8 font-normal wrap-anywhere")} scope="row">
                          {item.name}
                          {Math.abs(item.amount - item.standard) > 1e-6 ? <span className="block text-[10px] text-slate-500">{volumeFormat.format(item.amount)} físico</span> : null}
                        </th>
                        <td className={cn(volumeColumn, "border-r border-r-slate-200")}><Amount value={item.standard} /></td>
                        <td aria-hidden="true" className="border-l border-slate-100" colSpan={months.length + 2} />
                      </tr>
                    ))
                  ) : (
                    <tr className="[&>td]:border-t [&>th]:border-t">
                      <th className={cn(identityColumn, "pl-8 font-normal text-slate-500")} scope="row">Sem material em estoque</th>
                      <td aria-hidden="true" colSpan={months.length + 3} />
                    </tr>
                  )
                ) : null}
              </tbody>
            );
          })}
          {!rows.length ? (
            <tbody>
              <tr>
                <td className="sticky left-0 px-2.5 py-5 text-slate-500">{focusMonth ? `Sem aplicações planejadas em ${formatMonth(focusMonth)} com os filtros atuais.` : "Sem aplicações planejadas no período e filtros."}</td>
                <td aria-hidden="true" colSpan={months.length + 3} />
              </tr>
            </tbody>
          ) : null}
        </table>
      </div>
      <p className="text-xs text-slate-500">
        Estoque atual: saldo físico (BATCH/MB52) de todos os materiais conciliados ao material padrão, no núcleo filtrado. Saldo após período = estoque atual − total planejado no período (não considera trânsito nem pedidos).
        {missingDates ? ` ${missingDates} registros do planejamento sem data não entram nos meses.` : ""}
      </p>
    </section>
  );
}
