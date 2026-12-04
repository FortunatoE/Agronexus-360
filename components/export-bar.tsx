"use client";

import { useState } from "react";
import type { SummarySheet } from "@/lib/plot-summary";
import { canShareFiles, exportExcel, exportImage, exportPdf, shareImage } from "@/lib/summary-export";

// Botões para baixar tabelas em imagem, PDF ou Excel — feitos para repassar no WhatsApp.
// No celular, "Compartilhar" abre a folha de compartilhar com a imagem.
export function ExportBar({ title, sheets, label = "Baixar" }: { title: string; sheets: SummarySheet[]; label?: string }) {
  const [busy, setBusy] = useState("");
  const [error, setError] = useState("");
  const run = async (key: string, action: () => Promise<void>) => {
    setBusy(key);
    setError("");
    try {
      await action();
    } catch (failure) {
      if ((failure as Error)?.name !== "AbortError") setError((failure as Error)?.message || "Não foi possível exportar.");
    } finally {
      setBusy("");
    }
  };
  const disabled = !sheets.length || Boolean(busy);
  const button = "min-h-9 rounded-lg border border-slate-300 bg-white px-3 text-sm font-semibold text-slate-800 hover:bg-slate-50 disabled:opacity-50";
  return (
    <div className="flex flex-wrap items-center gap-2">
      <span className="text-xs font-semibold uppercase text-slate-500">{label}</span>
      {canShareFiles() ? <button className="min-h-9 rounded-lg bg-emerald-700 px-3 text-sm font-semibold text-white hover:bg-emerald-800 disabled:opacity-50" disabled={disabled} onClick={() => run("share", () => shareImage(title, sheets))} type="button">{busy === "share" ? "Gerando…" : "Compartilhar (WhatsApp)"}</button> : null}
      <button className={button} disabled={disabled} onClick={() => run("png", () => exportImage(title, sheets))} type="button">{busy === "png" ? "Gerando…" : "Imagem"}</button>
      <button className={button} disabled={disabled} onClick={() => run("pdf", () => exportPdf(title, sheets))} type="button">{busy === "pdf" ? "Gerando…" : "PDF"}</button>
      <button className={button} disabled={disabled} onClick={() => run("xlsx", () => exportExcel(title, sheets))} type="button">{busy === "xlsx" ? "Gerando…" : "Excel"}</button>
      {error ? <span className="text-sm text-rose-700" role="alert">{error}</span> : null}
    </div>
  );
}
