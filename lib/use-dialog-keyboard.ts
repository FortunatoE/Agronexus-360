import { useEffect } from "react";

const focusable = 'a[href], button:not([disabled]), input:not([disabled]), select:not([disabled]), textarea:not([disabled]), [tabindex]:not([tabindex="-1"])';

function topDialog() {
  const dialogs = document.querySelectorAll<HTMLElement>('[role="dialog"]');
  return dialogs.length ? dialogs[dialogs.length - 1] : null;
}

function closeButton(dialog: HTMLElement) {
  return [...dialog.querySelectorAll<HTMLButtonElement>("button")].find(
    (button) => button.getAttribute("aria-label")?.startsWith("Fechar") || button.textContent?.trim() === "Fechar",
  );
}

// Comportamento de teclado para todos os modais: o foco entra ao abrir, fica
// preso enquanto aberto, Esc fecha e o foco volta para quem abriu.
export function useDialogKeyboard() {
  useEffect(() => {
    let current: HTMLElement | null = null;
    const openers: { dialog: HTMLElement; opener: HTMLElement | null }[] = [];
    let lastOutside: HTMLElement | null = null;

    // Guarda quem abriu o modal. Nem todo navegador foca o botão no clique,
    // por isso o clique também é registrado.
    const remember = (event: Event) => {
      const target = (event.target as HTMLElement).closest<HTMLElement>(focusable);
      if (target && !target.closest('[role="dialog"]')) lastOutside = target;
    };

    const sync = () => {
      const dialog = topDialog();
      if (dialog === current) return;
      current = dialog;
      // Modais fechados devolvem o foco ao elemento que os abriu.
      let restore: HTMLElement | null = null;
      while (openers.length && !openers[openers.length - 1].dialog.isConnected) restore = openers.pop()!.opener;
      if (dialog && !openers.some((item) => item.dialog === dialog)) {
        openers.push({ dialog, opener: lastOutside });
        if (!dialog.contains(document.activeElement)) {
          const target = closeButton(dialog) || dialog.querySelector<HTMLElement>(focusable);
          target?.focus();
        }
      } else if (restore?.isConnected) {
        restore.focus();
      }
    };

    const onKeyDown = (event: KeyboardEvent) => {
      const dialog = topDialog();
      if (!dialog) return;
      if (event.key === "Escape" && !event.defaultPrevented) {
        closeButton(dialog)?.click();
        return;
      }
      if (event.key !== "Tab") return;
      const items = [...dialog.querySelectorAll<HTMLElement>(focusable)].filter((item) => item.offsetParent !== null);
      if (!items.length) return;
      const first = items[0];
      const last = items[items.length - 1];
      const outside = !dialog.contains(document.activeElement);
      if (event.shiftKey && (outside || document.activeElement === first)) {
        event.preventDefault();
        last.focus();
      } else if (!event.shiftKey && (outside || document.activeElement === last)) {
        event.preventDefault();
        first.focus();
      }
    };

    const observer = new MutationObserver(sync);
    observer.observe(document.body, { childList: true, subtree: true });
    document.addEventListener("focusin", remember);
    document.addEventListener("click", remember, true);
    document.addEventListener("keydown", onKeyDown);
    return () => {
      observer.disconnect();
      document.removeEventListener("focusin", remember);
      document.removeEventListener("click", remember, true);
      document.removeEventListener("keydown", onKeyDown);
    };
  }, []);
}
