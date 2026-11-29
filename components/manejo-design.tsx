"use client";

import { useCallback, useEffect, useMemo, useRef, useState } from "react";
import { designArea, hectareDose, productVolume, type ManejoDesign, type ManejoProduct } from "@/lib/manejo-parse";

type StoredFile = {
  key: string;
  fileName: string;
  culture: string;
  family: string;
  designs: ManejoDesign[];
  warnings: string[];
  origin: string;
  importedBy: string;
  importedAt: string;
};
type UploadResult = { fileName: string; ok: boolean; text: string };

const cultureOrder = ["Soja", "Soja regenerativa", "Algodão", "Milho", "Várias culturas"];
const groupOrder = ["Herbicida", "Fungicida", "Inseticida", "Nematicida", "TS e sulco", "Fert foliar", "Adjuvante", "Regulador", "Desfolha"];
const familyOrder = ["Manejo", "Herbicida", "Fungicida", "Nematicida", "TS e sulco"];
const dateTime = new Intl.DateTimeFormat("pt-BR", { dateStyle: "short", timeStyle: "short" });
const dose = new Intl.NumberFormat("pt-BR", { maximumFractionDigits: 3 });
const whole = new Intl.NumberFormat("pt-BR", { maximumFractionDigits: 0 });
const formatLabels: Record<ManejoDesign["format"], string> = { receita: "Receita", talhao: "Por talhão", variedade: "Por variedade", tratamento: "TS e sulco" };
const orderOf = (list: string[], value: string) => (list.indexOf(value) < 0 ? 99 : list.indexOf(value));

async function loadFiles() {
  const response = await fetch("/api/imports?kind=manejo", { credentials: "include" });
  const result = (await response.json().catch(() => ({}))) as { files?: StoredFile[]; error?: string };
  if (!response.ok) throw new Error(result.error || "Não foi possível carregar o desenho de manejo.");
  return result.files || [];
}

type Entry = { design: ManejoDesign; file: StoredFile };

export function ManejoDesignView({ isAdmin }: { isAdmin: boolean }) {
  const [files, setFiles] = useState<StoredFile[] | null>(null);
  const [error, setError] = useState("");
  const [culture, setCulture] = useState("");
  const [group, setGroup] = useState("Todos");
  const [selectedId, setSelectedId] = useState("");
  const [uploads, setUploads] = useState<UploadResult[]>([]);
  const [busy, setBusy] = useState(false);
  const [showFiles, setShowFiles] = useState(false);
  const input = useRef<HTMLInputElement>(null);

  const refresh = useCallback(async () => {
    const list = await loadFiles();
    setFiles(list);
    return list;
  }, []);

  useEffect(() => {
    let alive = true;
    loadFiles()
      .then((list) => alive && setFiles(list))
      .catch((reason) => alive && setError(reason instanceof Error ? reason.message : "Falha ao carregar."));
    return () => {
      alive = false;
    };
  }, []);

  // Ordem de leitura dos coordenadores: manejo geral, herbicida, fungicida, nematicida, TS.
  const entries = useMemo<Entry[]>(
    () =>
      [...(files || [])]
        .sort((a, b) => orderOf(familyOrder, a.family) - orderOf(familyOrder, b.family) || a.fileName.localeCompare(b.fileName))
        .flatMap((file) => file.designs.map((design) => ({ design, file }))),
    [files],
  );
  const cultures = useMemo(() => [...new Set(entries.map((entry) => entry.design.culture))].sort((a, b) => orderOf(cultureOrder, a) - orderOf(cultureOrder, b)), [entries]);
  const activeCulture = cultures.includes(culture) ? culture : cultures[0] || "";
  const inCulture = entries.filter((entry) => entry.design.culture === activeCulture);
  const groups = [...new Set(inCulture.flatMap((entry) => entry.design.products.map((product) => product.group)))].sort((a, b) => orderOf(groupOrder, a) - orderOf(groupOrder, b) || a.localeCompare(b));
  const activeGroup = group === "Todos" || groups.includes(group) ? group : "Todos";
  const visible = inCulture.filter((entry) => activeGroup === "Todos" || entry.design.products.some((product) => product.group === activeGroup));
  const selected = visible.find((entry) => entry.design.id === selectedId) || visible[0];

  async function upload(list: FileList | null) {
    if (!list?.length) return;
    setBusy(true);
    const results: UploadResult[] = [];
    for (const file of [...list]) {
      try {
        const response = await fetch(`/api/imports?name=${encodeURIComponent(file.name)}`, {
          method: "POST",
          credentials: "include",
          headers: { "Content-Type": "application/octet-stream" },
          body: await file.arrayBuffer(),
        });
        const body = (await response.json().catch(() => ({}))) as { error?: string; skipped?: boolean; designs?: number; products?: number; warnings?: string[] };
        if (!response.ok) results.push({ fileName: file.name, ok: false, text: body.error || "Falha ao importar." });
        else if (body.skipped) results.push({ fileName: file.name, ok: true, text: "Sem mudança desde a última importação." });
        else results.push({ fileName: file.name, ok: true, text: `${body.designs} manejo(s), ${body.products} produto(s)${body.warnings?.length ? ` · ${body.warnings.join(" ")}` : ""}` });
      } catch {
        results.push({ fileName: file.name, ok: false, text: "Falha de conexão." });
      }
    }
    setUploads(results);
    try {
      await refresh();
    } catch (reason) {
      setError(reason instanceof Error ? reason.message : "Falha ao recarregar.");
    }
    setBusy(false);
    if (input.current) input.current.value = "";
  }

  async function remove(file: StoredFile) {
    if (!window.confirm(`Remover ${file.fileName} do desenho de manejo?`)) return;
    const response = await fetch(`/api/imports?kind=manejo&key=${encodeURIComponent(file.key)}`, { method: "DELETE", credentials: "include" });
    if (!response.ok) setError(((await response.json().catch(() => ({}))) as { error?: string }).error || "Não foi possível remover.");
    await refresh().catch(() => undefined);
  }

  async function exportCulture() {
    const XLSX = await import("xlsx");
    const rows = inCulture.flatMap(({ design, file }) => {
      const area = designArea(design);
      return design.products.flatMap((product) =>
        design.applications
          .filter((application) => (product.doses[application.key] || 0) > 0)
          .map((application) => ({
            Cultura: design.culture,
            Arquivo: file.fileName,
            Manejo: design.name,
            Formato: formatLabels[design.format],
            Grupo: product.group,
            Produto: product.product,
            Aplicação: application.label,
            Momento: application.timing,
            DAE: application.dae,
            Dose: product.doses[application.key],
            Unidade: application.unit,
            Talhões: design.plots.length || null,
            "Área (ha)": area || null,
            Volume: application.unit === "dose/ha" && area ? product.doses[application.key] * area : null,
            Variedades: design.varieties.join(", "),
          })),
      );
    });
    const plots = inCulture.flatMap(({ design }) => design.plots.map((plot) => ({ Manejo: design.name, Arquivo: design.sheet, Núcleo: plot.nucleus, Fazenda: plot.farm, Talhão: plot.plot, "Área (ha)": plot.area, Variedade: plot.variety, Tecnologia: plot.tech })));
    const book = XLSX.utils.book_new();
    XLSX.utils.book_append_sheet(book, XLSX.utils.json_to_sheet(rows), "Desenho");
    if (plots.length) XLSX.utils.book_append_sheet(book, XLSX.utils.json_to_sheet(plots), "Talhões");
    XLSX.writeFile(book, `desenho-manejo-${activeCulture.toLowerCase().replace(/\s+/g, "-")}.xlsx`);
  }

  return (
    <section className="space-y-4">
      <section className="rounded-2xl border border-slate-200 bg-white p-5 shadow-sm">
        <div className="flex flex-wrap items-start justify-between gap-3">
          <div>
            <p className="max-w-3xl text-sm text-slate-600">
              O desenho a ser seguido por cultura e grupo, como nas planilhas dos coordenadores. Não altera o planejamento importado do SAP.
            </p>
          </div>
          <div className="flex flex-wrap gap-2">
            {inCulture.length ? (
              <button className="rounded-xl border border-slate-300 px-4 py-2 text-sm font-bold" onClick={() => void exportCulture()} type="button">
                Exportar {activeCulture}
              </button>
            ) : null}
            {isAdmin ? (
              <>
                <input accept=".xlsx,.xlsm" className="hidden" multiple onChange={(event) => void upload(event.target.files)} ref={input} type="file" />
                <button className="rounded-xl bg-emerald-800 px-4 py-2 text-sm font-bold text-white disabled:opacity-60" disabled={busy} onClick={() => input.current?.click()} type="button">
                  {busy ? "Importando…" : "Importar planilhas"}
                </button>
              </>
            ) : null}
          </div>
        </div>
        {error ? <p className="mt-3 rounded-xl border border-rose-300 bg-rose-50 p-3 text-sm text-rose-800" role="alert">{error}</p> : null}
        {uploads.length ? (
          <ul className="mt-3 grid gap-1 rounded-xl border border-slate-200 p-3 text-sm" aria-label="Resultado da importação">
            {uploads.map((item) => (
              <li className={item.ok ? "text-emerald-900" : "text-rose-800"} key={item.fileName}>
                <strong>{item.fileName}</strong>: {item.text}
              </li>
            ))}
          </ul>
        ) : null}
        {files && files.length ? (
          <div className="mt-3">
            <button aria-expanded={showFiles} className="text-sm font-semibold text-emerald-800" onClick={() => setShowFiles(!showFiles)} type="button">
              {showFiles ? "Ocultar" : "Ver"} arquivos importados ({files.length})
            </button>
            {showFiles ? (
              <div className="mt-2 overflow-x-auto rounded-xl border border-slate-200">
                <table className="w-full min-w-[720px] text-left text-sm">
                  <thead className="bg-slate-50 text-xs uppercase text-slate-600">
                    <tr>{["Arquivo", "Cultura · grupo", "Manejos", "Importado", "Avisos", ""].map((head) => <th className="px-3 py-2 font-semibold" key={head}>{head}</th>)}</tr>
                  </thead>
                  <tbody className="divide-y divide-slate-100">
                    {files.map((file) => (
                      <tr key={file.key}>
                        <td className="px-3 py-2 font-medium">{file.fileName}</td>
                        <td className="px-3 py-2">{file.culture} · {file.family}</td>
                        <td className="px-3 py-2 tabular-nums">{file.designs.length}</td>
                        <td className="px-3 py-2 whitespace-nowrap">{dateTime.format(new Date(file.importedAt))}<span className="block text-xs text-slate-500">{file.origin === "power-automate" ? "Power Automate" : file.importedBy}</span></td>
                        <td className="px-3 py-2 text-xs text-slate-600">{file.warnings.join(" ") || "—"}</td>
                        <td className="px-3 py-2">{isAdmin ? <button className="text-xs font-semibold text-rose-800" onClick={() => void remove(file)} type="button">Remover</button> : null}</td>
                      </tr>
                    ))}
                  </tbody>
                </table>
              </div>
            ) : null}
          </div>
        ) : null}
      </section>

      {files === null && !error ? <p className="text-sm text-slate-500">Carregando…</p> : null}
      {files && !files.length ? (
        <section className="rounded-2xl border border-dashed border-slate-300 bg-white p-6 text-sm text-slate-600">
          Nenhuma planilha importada. {isAdmin ? "Use “Importar planilhas” e escolha os arquivos MANEJO, HERBICIDA, FUNGICIDA, TS e SULCO e COUNTER." : "Peça a um administrador para importar as planilhas do desenho de manejo."}
        </section>
      ) : null}

      {cultures.length ? (
        <>
          <div className="flex flex-wrap gap-2" role="tablist" aria-label="Cultura">
            {cultures.map((item) => (
              <button
                aria-selected={item === activeCulture}
                className={`rounded-xl px-4 py-2 text-sm font-bold ${item === activeCulture ? "bg-emerald-800 text-white" : "border border-slate-300 bg-white text-slate-700"}`}
                key={item}
                onClick={() => { setCulture(item); setGroup("Todos"); setSelectedId(""); }}
                role="tab"
                type="button"
              >
                {item}
              </button>
            ))}
          </div>
          <div className="flex flex-wrap gap-2" aria-label="Grupo">
            {["Todos", ...groups].map((item) => (
              <button
                aria-pressed={item === activeGroup}
                className={`rounded-full px-3 py-1 text-xs font-bold ${item === activeGroup ? "bg-emerald-100 text-emerald-900 ring-1 ring-emerald-700" : "border border-slate-300 bg-white text-slate-600"}`}
                key={item}
                onClick={() => { setGroup(item); setSelectedId(""); }}
                type="button"
              >
                {item}
              </button>
            ))}
          </div>

          <div className="grid gap-4 xl:grid-cols-[300px_minmax(0,1fr)]">
            <nav aria-label="Manejos" className="grid max-h-[760px] content-start gap-3 overflow-y-auto pr-1">
              {[...new Set(visible.map((entry) => entry.file.key))].map((fileKey) => {
                const list = visible.filter((entry) => entry.file.key === fileKey);
                return (
                  <div key={fileKey}>
                    <p className="px-1 pb-1 text-[11px] font-bold uppercase tracking-wide text-slate-500">{list[0].file.family} · {list[0].file.fileName.replace(/\.(xlsx|xlsm)$/i, "")}</p>
                    <ul className="grid gap-1.5">
                      {list.map(({ design }) => {
                        const area = designArea(design);
                        const active = selected?.design.id === design.id;
                        return (
                          <li key={design.id}>
                            <button
                              aria-current={active ? "true" : undefined}
                              className={`w-full rounded-xl border p-3 text-left text-sm ${active ? "border-emerald-700 bg-emerald-50" : "border-slate-200 bg-white hover:border-slate-300"}`}
                              onClick={() => setSelectedId(design.id)}
                              type="button"
                            >
                              <span className="font-semibold">{design.name}</span>
                              <span className="block text-xs text-slate-500">
                                {design.applications.length} aplicação(ões) · {design.products.length} produto(s)
                                {design.plots.length ? ` · ${design.plots.length} talhões · ${whole.format(area)} ha` : ""}
                                {design.format === "variedade" ? ` · ${design.varieties.length} variedade(s)` : ""}
                              </span>
                            </button>
                          </li>
                        );
                      })}
                    </ul>
                  </div>
                );
              })}
              {!visible.length ? <p className="text-sm text-slate-500">Nenhum manejo com {activeGroup.toLowerCase()} nesta cultura.</p> : null}
            </nav>
            {selected ? <DesignDetail entry={selected} group={activeGroup} /> : null}
          </div>
        </>
      ) : null}
    </section>
  );
}

function DesignDetail({ entry, group }: { entry: Entry; group: string }) {
  const { design, file } = entry;
  const [showPlots, setShowPlots] = useState(false);
  const area = designArea(design);
  const products = design.products.filter((product) => group === "Todos" || product.group === group);
  const applications = design.applications.filter((application) => products.some((product) => (product.doses[application.key] || 0) > 0));
  const byGroup = [...new Set(products.map((product) => product.group))].sort((a, b) => orderOf(groupOrder, a) - orderOf(groupOrder, b));
  const nuclei = [...design.plots.reduce((map, plot) => {
    const current = map.get(plot.nucleus) || { plots: 0, area: 0 };
    map.set(plot.nucleus, { plots: current.plots + 1, area: current.area + plot.area });
    return map;
  }, new Map<string, { plots: number; area: number }>())].sort((a, b) => b[1].area - a[1].area);
  const units = [...new Set(applications.map((application) => application.unit))];

  const row = (product: ManejoProduct) => {
    const perHectare = hectareDose(product, applications);
    const volume = productVolume(product, applications, area);
    return (
      <tr key={`${product.group}-${product.product}`}>
        <th className="sticky left-0 z-10 bg-white px-3 py-2 text-left font-medium" scope="row">{product.product}</th>
        {applications.map((application) => {
          const value = product.doses[application.key];
          return <td className={`px-2 py-2 text-center tabular-nums ${value ? "bg-emerald-50 font-semibold text-emerald-950" : "text-slate-300"}`} key={application.key}>{value ? dose.format(value) : "·"}</td>;
        })}
        <td className="px-3 py-2 text-right tabular-nums">{perHectare ? dose.format(perHectare) : "—"}</td>
        <td className="px-3 py-2 text-right tabular-nums">{product.applications}</td>
        {area ? <td className="px-3 py-2 text-right tabular-nums">{volume !== null ? whole.format(volume) : "—"}</td> : null}
      </tr>
    );
  };

  return (
    <article className="min-w-0 rounded-2xl border border-slate-200 bg-white p-5 shadow-sm" aria-label={`Manejo ${design.name}`}>
      <div className="flex flex-wrap items-start justify-between gap-3">
        <div>
          <p className="text-xs font-bold uppercase tracking-wide text-slate-500">{design.culture} · {design.family} · {formatLabels[design.format]}</p>
          <h3 className="mt-1 text-lg font-semibold">{design.name}</h3>
          <p className="mt-1 text-xs text-slate-500">{file.fileName} › aba {design.sheet}{design.note ? ` · ${design.note}` : ""}</p>
        </div>
        <dl className="grid grid-cols-3 gap-3 text-sm">
          <div><dt className="text-xs text-slate-500">Aplicações</dt><dd className="font-semibold tabular-nums">{applications.length}</dd></div>
          <div><dt className="text-xs text-slate-500">Talhões</dt><dd className="font-semibold tabular-nums">{design.plots.length || "—"}</dd></div>
          <div><dt className="text-xs text-slate-500">Área</dt><dd className="font-semibold tabular-nums">{area ? `${whole.format(area)} ha` : "—"}</dd></div>
        </dl>
      </div>

      {products.length ? (
        <div className="mt-4 overflow-x-auto rounded-xl border border-slate-200">
          <table className="w-full text-sm">
            <thead className="bg-slate-50 text-xs text-slate-600">
              <tr>
                <th className="sticky left-0 z-10 min-w-[180px] bg-slate-50 px-3 py-2 text-left font-semibold uppercase">Produto</th>
                {applications.map((application) => (
                  <th className="min-w-[84px] px-2 py-2 text-center align-bottom font-semibold" key={application.key} scope="col">
                    {application.label}
                    {application.timing ? <span className="block font-normal text-slate-500">{application.timing}</span> : null}
                    {units.length > 1 ? <span className="block font-normal text-slate-400">{application.unit}</span> : null}
                  </th>
                ))}
                <th className="px-3 py-2 text-right font-semibold uppercase">Total/ha</th>
                <th className="px-3 py-2 text-right font-semibold uppercase">Nº</th>
                {area ? <th className="px-3 py-2 text-right font-semibold uppercase">Volume</th> : null}
              </tr>
            </thead>
            {byGroup.map((name) => (
              <tbody className="divide-y divide-slate-100" key={name}>
                {byGroup.length > 1 ? (
                  <tr><th className="sticky left-0 bg-slate-100 px-3 py-1.5 text-left text-xs font-bold uppercase text-slate-600" colSpan={applications.length + (area ? 4 : 3)} scope="rowgroup">{name}</th></tr>
                ) : null}
                {products.filter((product) => product.group === name).map(row)}
              </tbody>
            ))}
          </table>
        </div>
      ) : (
        <p className="mt-4 text-sm text-slate-500">Nenhum produto deste grupo neste manejo.</p>
      )}
      <p className="mt-2 text-xs text-slate-500">
        Doses {units.includes("dose/100 kg") ? "por hectare e, no tratamento de semente, por 100 kg de semente" : "por hectare"}, como estão na planilha.
        {area ? " Volume = soma das doses por hectare × área dos talhões." : design.format === "receita" ? " O arquivo não informa os talhões deste manejo; por isso não há volume." : ""}
      </p>

      {design.varieties.length ? (
        <section className="mt-4">
          <h4 className="text-sm font-semibold">{design.format === "variedade" ? "Variedades que seguem este manejo" : "Variedades nos talhões"}</h4>
          <p className="mt-1 text-sm text-slate-700">{design.varieties.join(" · ")}</p>
          {design.note && design.format === "variedade" ? <p className="mt-1 text-xs text-slate-500">Tecnologias: {design.note}</p> : null}
        </section>
      ) : null}

      {design.plots.length ? (
        <section className="mt-4">
          <div className="flex flex-wrap items-center justify-between gap-2">
            <h4 className="text-sm font-semibold">Abrangência por núcleo</h4>
            <button aria-expanded={showPlots} className="text-sm font-semibold text-emerald-800" onClick={() => setShowPlots(!showPlots)} type="button">
              {showPlots ? "Ocultar talhões" : `Ver ${design.plots.length} talhões`}
            </button>
          </div>
          <div className="mt-2 flex flex-wrap gap-2">
            {nuclei.map(([nucleus, info]) => (
              <span className="rounded-lg border border-slate-200 px-3 py-1.5 text-sm" key={nucleus}>
                <strong>{nucleus}</strong> · {info.plots} talhões · {whole.format(info.area)} ha
              </span>
            ))}
          </div>
          {showPlots ? (
            <div className="mt-2 max-h-[360px] overflow-auto rounded-xl border border-slate-200">
              <table className="w-full min-w-[640px] text-left text-sm">
                <thead className="sticky top-0 bg-slate-50 text-xs uppercase text-slate-600">
                  <tr>{["Núcleo", "Fazenda", "Talhão", "Área (ha)", "Variedade", "Tecnologia"].map((head) => <th className="px-3 py-2 font-semibold" key={head}>{head}</th>)}</tr>
                </thead>
                <tbody className="divide-y divide-slate-100">
                  {design.plots.map((plot, index) => (
                    <tr key={`${plot.nucleus}-${plot.plot}-${index}`}>
                      <td className="px-3 py-1.5">{plot.nucleus}</td>
                      <td className="px-3 py-1.5">{plot.farm}</td>
                      <td className="px-3 py-1.5 font-medium">{plot.plot}</td>
                      <td className="px-3 py-1.5 tabular-nums">{whole.format(plot.area)}</td>
                      <td className="px-3 py-1.5">{plot.variety || "—"}</td>
                      <td className="px-3 py-1.5">{plot.tech || "—"}</td>
                    </tr>
                  ))}
                </tbody>
              </table>
            </div>
          ) : null}
        </section>
      ) : null}
    </article>
  );
}
