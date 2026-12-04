// Exporta visões de resumo (SummarySheet) em Excel, PDF e imagem PNG — pensadas para
// serem repassadas por WhatsApp. Só roda no navegador.
import { formatCell, type SummarySheet } from "./plot-summary";

const slug = (text: string) => text.normalize("NFD").replace(/[̀-ͯ]/g, "").replace(/[^a-zA-Z0-9]+/g, "-").replace(/^-|-$/g, "").toLowerCase();
const stamp = () => new Date().toLocaleDateString("pt-BR");

function download(blob: Blob, name: string) {
  const url = URL.createObjectURL(blob);
  const link = document.createElement("a");
  link.href = url;
  link.download = name;
  link.click();
  setTimeout(() => URL.revokeObjectURL(url), 1000);
}

export async function exportExcel(title: string, sheets: SummarySheet[]) {
  const XLSX = await import("xlsx");
  const book = XLSX.utils.book_new();
  const used = new Set<string>();
  for (const sheet of sheets) {
    const rows: (string | number)[][] = [[sheet.title], ...(sheet.note ? [[sheet.note]] : []), [], sheet.columns, ...sheet.rows, ...(sheet.total ? [sheet.total] : [])];
    let name = sheet.title.replace(/[\\/?*[\]:]/g, " ").slice(0, 31);
    while (used.has(name)) name = `${name.slice(0, 28)} ${used.size}`;
    used.add(name);
    XLSX.utils.book_append_sheet(book, XLSX.utils.aoa_to_sheet(rows), name);
  }
  XLSX.writeFile(book, `${slug(title)}.xlsx`);
}

export async function exportPdf(title: string, sheets: SummarySheet[]) {
  const [{ jsPDF }, { default: autoTable }] = await Promise.all([import("jspdf"), import("jspdf-autotable")]);
  const wide = sheets.some((sheet) => sheet.columns.length > 7);
  const doc = new jsPDF({ orientation: wide ? "landscape" : "portrait", unit: "pt", format: "a4" });
  doc.setFontSize(14);
  doc.text(title, 40, 40);
  doc.setFontSize(9);
  doc.setTextColor(100);
  doc.text(`Gerado em ${stamp()}`, 40, 56);
  let y = 76;
  for (const sheet of sheets) {
    const pageHeight = doc.internal.pageSize.getHeight();
    if (y > pageHeight - 100) { doc.addPage(); y = 40; }
    doc.setFontSize(11);
    doc.setTextColor(6, 78, 59);
    doc.text(sheet.title, 40, y);
    y += 6;
    if (sheet.note) { doc.setFontSize(8); doc.setTextColor(100); doc.text(sheet.note, 40, y + 8); y += 12; }
    const right = sheet.kinds.map((kind) => kind !== "text");
    autoTable(doc, {
      startY: y + 4,
      head: [sheet.columns],
      body: sheet.rows.map((row) => row.map((value, index) => formatCell(value, sheet.kinds[index]))),
      foot: sheet.total ? [sheet.total.map((value, index) => formatCell(value, sheet.kinds[index]))] : undefined,
      margin: { left: 40, right: 40 },
      styles: { fontSize: 8, cellPadding: 3 },
      headStyles: { fillColor: [4, 120, 87], textColor: 255 },
      footStyles: { fillColor: [236, 253, 245], textColor: [6, 78, 59], fontStyle: "bold" },
      alternateRowStyles: { fillColor: [248, 250, 252] },
      columnStyles: Object.fromEntries(right.map((isRight, index) => [index, { halign: isRight ? "right" : "left" }])),
      showFoot: "lastPage",
    });
    y = (doc as unknown as { lastAutoTable: { finalY: number } }).lastAutoTable.finalY + 24;
  }
  download(doc.output("blob"), `${slug(title)}.pdf`);
}

// Imagem desenhada no canvas (nítida no celular): título, data e cada visão em tabela.
export async function renderImage(title: string, sheets: SummarySheet[]): Promise<Blob> {
  const scale = 2;
  const pad = 24;
  const rowH = 26;
  const font = (weight: number, size: number) => `${weight} ${size}px system-ui, -apple-system, "Segoe UI", Roboto, sans-serif`;
  const measure = document.createElement("canvas").getContext("2d")!;
  const layouts = sheets.map((sheet) => {
    const cells = [sheet.columns, ...sheet.rows.map((row) => row.map((value, index) => formatCell(value, sheet.kinds[index]))), ...(sheet.total ? [sheet.total.map((value, index) => formatCell(value, sheet.kinds[index]))] : [])];
    const widths = sheet.columns.map((_, col) => Math.min(260, Math.max(...cells.map((row, index) => { measure.font = font(index === 0 || (sheet.total && index === cells.length - 1) ? 700 : 400, 13); return measure.measureText(String(row[col] ?? "")).width; })) + 20));
    return { sheet, cells, widths, width: widths.reduce((sum, value) => sum + value, 0) };
  });
  const width = Math.max(420, ...layouts.map((layout) => layout.width)) + pad * 2;
  const height = pad + 58 + layouts.reduce((sum, layout) => sum + 34 + (layout.sheet.note ? 18 : 0) + layout.cells.length * rowH + 20, 0) + pad;
  const canvas = document.createElement("canvas");
  canvas.width = width * scale;
  canvas.height = height * scale;
  const ctx = canvas.getContext("2d")!;
  ctx.scale(scale, scale);
  ctx.fillStyle = "#ffffff";
  ctx.fillRect(0, 0, width, height);
  ctx.textBaseline = "middle";
  ctx.fillStyle = "#064e3b";
  ctx.font = font(700, 18);
  ctx.fillText(title, pad, pad + 12);
  ctx.fillStyle = "#64748b";
  ctx.font = font(400, 12);
  ctx.fillText(`AgroNexus · ${stamp()}`, pad, pad + 36);
  let y = pad + 58;
  const clip = (text: string, max: number) => {
    if (ctx.measureText(text).width <= max) return text;
    let cut = text;
    while (cut.length > 1 && ctx.measureText(`${cut}…`).width > max) cut = cut.slice(0, -1);
    return `${cut}…`;
  };
  for (const { sheet, cells, widths } of layouts) {
    ctx.fillStyle = "#064e3b";
    ctx.font = font(700, 15);
    ctx.fillText(sheet.title, pad, y + 12);
    y += 30;
    if (sheet.note) { ctx.fillStyle = "#64748b"; ctx.font = font(400, 11); ctx.fillText(sheet.note, pad, y + 4); y += 18; }
    cells.forEach((row, index) => {
      const isHead = index === 0;
      const isTotal = Boolean(sheet.total) && index === cells.length - 1;
      const rowWidth = widths.reduce((sum, value) => sum + value, 0);
      ctx.fillStyle = isHead ? "#047857" : isTotal ? "#ecfdf5" : index % 2 ? "#ffffff" : "#f8fafc";
      ctx.fillRect(pad, y, rowWidth, rowH);
      let x = pad;
      row.forEach((value, col) => {
        const right = sheet.kinds[col] !== "text";
        ctx.font = font(isHead || isTotal ? 700 : 400, 13);
        ctx.fillStyle = isHead ? "#ffffff" : isTotal ? "#064e3b" : "#0f172a";
        const text = clip(String(value ?? ""), widths[col] - 20);
        ctx.textAlign = right ? "right" : "left";
        ctx.fillText(text, right ? x + widths[col] - 10 : x + 10, y + rowH / 2);
        x += widths[col];
      });
      ctx.textAlign = "left";
      y += rowH;
    });
    y += 20;
  }
  return new Promise((resolve, reject) => canvas.toBlob((blob) => (blob ? resolve(blob) : reject(new Error("Não foi possível gerar a imagem."))), "image/png"));
}

export async function exportImage(title: string, sheets: SummarySheet[]) {
  download(await renderImage(title, sheets), `${slug(title)}.png`);
}

// No celular, abre a folha de compartilhar (WhatsApp incluso) com a imagem.
export function canShareFiles() {
  if (typeof navigator === "undefined" || !navigator.canShare) return false;
  try { return navigator.canShare({ files: [new File([""], "a.png", { type: "image/png" })] }); } catch { return false; }
}

export async function shareImage(title: string, sheets: SummarySheet[]) {
  const file = new File([await renderImage(title, sheets)], `${slug(title)}.png`, { type: "image/png" });
  await navigator.share({ files: [file], title });
}
