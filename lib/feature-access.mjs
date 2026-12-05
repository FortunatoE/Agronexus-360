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

// Perfis de usuário. "viewer" é o Administrativo (operador), o perfil que já existia.
export const roles = ["admin", "coordenador", "tecnico", "viewer"];
export const roleLabels = {
  admin: "Admin (insumos)",
  coordenador: "Coordenador de produção",
  tecnico: "Responsável técnico",
  viewer: "Administrativo (operador)",
};
export const normalizeRole = (role) => (roles.includes(role) ? role : "viewer");
export const roleLabel = (role) => roleLabels[normalizeRole(role)];
// Coordenador e responsável técnico veem todos os núcleos, mas as visões abrem no núcleo deles.
export const isProductionRole = (role) => role === "coordenador" || role === "tecnico";
// Admin e coordenadores alteram o planejamento (manejo, talhões, preparo, adubação, produtos aéreos…).
export const canEditPlanning = (user) => Boolean(user) && (user.role === "admin" || user.role === "coordenador");

export function canSeePreview(feature, user) {
  if (!user) return false;
  // Admin, coordenador e responsável técnico veem o planejamento; os demais só se estiverem na lista de teste.
  if (user.role === "admin" || isProductionRole(user.role)) return true;
  const allowed = previewAccess[feature] || [];
  return [user.name, user.display_name, user.username].some((value) => value && allowed.includes(plain(value)));
}
