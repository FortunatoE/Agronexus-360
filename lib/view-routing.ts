// Cada tela tem um endereço (#/acompanhamento), para o botão "voltar" funcionar
// e para um link abrir direto na tela certa.
export function viewSlug(view: string) {
  return view
    .normalize("NFD")
    .replace(/[̀-ͯ]/g, "")
    .toLowerCase()
    .trim()
    .replace(/[^a-z0-9]+/g, "-");
}

export function viewHash(view: string) {
  return `#/${viewSlug(view)}`;
}

export function viewFromHash(hash: string, views: readonly string[]) {
  const slug = hash.replace(/^#\/?/, "");
  return views.find((view) => viewSlug(view) === slug) ?? null;
}
