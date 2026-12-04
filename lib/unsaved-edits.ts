"use client";

import { useEffect, useMemo } from "react";

// Telas com edição não salva neste momento. O menu lateral consulta antes de trocar de tela,
// porque trocar desmonta a tela e o rascunho se perderia.
const dirtyScreens = new Set<symbol>();

export const hasUnsavedEdits = () => dirtyScreens.size > 0;

export const confirmLeaveEdits = () =>
  !hasUnsavedEdits() || window.confirm("Há alterações não salvas nesta tela. Sair e descartar?");

// Marca a tela como "com alterações": avisa ao fechar ou recarregar a aba e ao trocar de tela no menu.
export function useUnsavedFlag(dirty: boolean) {
  useEffect(() => {
    if (!dirty) return;
    const id = Symbol("edicao-nao-salva");
    dirtyScreens.add(id);
    const warn = (event: BeforeUnloadEvent) => {
      event.preventDefault();
      event.returnValue = "";
    };
    window.addEventListener("beforeunload", warn);
    return () => {
      dirtyScreens.delete(id);
      window.removeEventListener("beforeunload", warn);
    };
  }, [dirty]);
}

// Rascunho comparado com o que está salvo: só pergunta antes de descartar quando algo mudou.
export function useUnsavedEdits(draft: unknown, saved: unknown) {
  const dirty = useMemo(() => draft != null && JSON.stringify(draft) !== JSON.stringify(saved ?? null), [draft, saved]);
  useUnsavedFlag(dirty);
  const confirmDiscard = () => !dirty || window.confirm("Descartar as alterações? Elas não foram salvas.");
  return { dirty, confirmDiscard };
}
