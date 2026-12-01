// Telas em teste na produção: liberadas só para os usuários listados,
// pelo nome exibido ou pelo login. Usado pela tela e pelas APIs.
const plain = (value) =>
  String(value ?? "")
    .normalize("NFD")
    .replace(/[̀-ͯ]/g, "")
    .replace(/\s+/g, " ")
    .trim()
    .toLowerCase();

export const previewAccess = {
  manejo: ["emmanuel fortunato"],
  variedades: ["emmanuel fortunato"],
  // preparo de solo, corretivos, adubação e produtos aéreos
  planejamento: ["emmanuel fortunato"],
};

export function canSeePreview(feature, user) {
  if (!user) return false;
  const allowed = previewAccess[feature] || [];
  return [user.name, user.display_name, user.username].some((value) => value && allowed.includes(plain(value)));
}
