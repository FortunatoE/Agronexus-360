import { legacyCommercialClosings } from "./legacy-commercial-closings.js";
import {
  compactDatasets,
  currentUser,
  decodeSectionPayload,
  encodeSectionPayload,
  legacyDivergence,
  readSection,
  readWorkspaceSections,
  sendError,
  workspaceSections,
  writeSection,
} from "./_core.js";

// O operador precisa dos volumes dos fechamentos ("A faturar" e saldo comercial
// do DAP), mas não das condições comerciais. Só os campos abaixo são enviados.
// Todo campo novo de fechamento precisa entrar em uma das duas listas (há um teste).
export const operatorClosingFields = [
  "id", "cycle", "culture", "active", "product", "unit", "destination", "totalVolume", "invoicedVolume",
  "distribution", "orderKey", "orderNumber", "orderItem", "farmDeliveries", "groupFarms", "farmAllocations",
  "sourceType", "createdAt", "updatedAt",
];
export const hiddenClosingFields = { supplier: "", paymentDue: "", paymentMethod: "", currency: "", deliveryLocation: "", packaging: "", unitPrice: 0 };
const operatorSanitizedSections = new Set(["commercialClosings", "logistics"]);
// Coleções gravadas item a item (por id), para que edições simultâneas de
// pessoas diferentes sejam somadas em vez de uma sobrescrever a outra.
const collectionSections = new Set(["tasks", "auditEvents", "importHistory"]);
// Seções que são um objeto por fonte (MB52, CN52…). Só as fontes alteradas são
// enviadas e somadas à versão atual, então uma importação feita na tela não é
// recusada porque o Power Automate gravou outra fonte, e o envio não carrega
// todas as planilhas de uma vez (a Vercel recusa requisições acima de ~4,5 MB).
export const keyedSections = new Set(["datasets", "imports"]);
const maxKeyedItems = 200;
const importHistoryLimit = 80;
// O operador só registra e atualiza tarefas e eventos de auditoria.
const operatorWritableCollections = new Set(["tasks", "auditEvents"]);
const auditLimit = 120;
const maxPatchItems = 5000;

class HttpError extends Error {
  constructor(status, message) {
    super(message);
    this.status = status;
  }
}

export function operatorClosing(closing) {
  const visible = Object.fromEntries(operatorClosingFields.filter((field) => closing?.[field] !== undefined).map((field) => [field, closing[field]]));
  // Campos de texto ficam vazios (e não ausentes) porque as telas os leem como texto.
  return { ...visible, ...hiddenClosingFields };
}

function sanitizeForOperator(name, value) {
  if (name === "commercialClosings" && value && typeof value === "object") {
    return { closings: Array.isArray(value.closings) ? value.closings.map(operatorClosing) : [], annotations: [] };
  }
  // CPF e telefone de motoristas são dados pessoais usados só na logística (administrador).
  if (name === "logistics" && value && typeof value === "object") {
    return {
      ...value,
      drivers: Array.isArray(value.drivers)
        ? value.drivers.map((driver) => ({ id: driver?.id, fullName: driver?.fullName, createdAt: driver?.createdAt }))
        : [],
    };
  }
  return value;
}

async function seedLegacyCommercialClosings(sections) {
  // A carga é única e só entra quando a base central já existe.
  if (!Object.keys(sections).length) return;
  const current = sections.commercialClosings;
  const value = current ? decodeSectionPayload(current.payload) : undefined;
  const existing = Array.isArray(value?.closings) ? value.closings : [];
  if (existing.some((closing) => String(closing?.id || "").startsWith("legado-fechamento-26-27-") || closing?.sourceType === "compras-26-27")) return;
  const next = {
    ...(value && typeof value === "object" ? value : {}),
    annotations: Array.isArray(value?.annotations) ? value.annotations : [],
    closings: [...legacyCommercialClosings, ...existing],
  };
  const revision = await writeSection("commercialClosings", next, current?.revision ?? null);
  if (revision) sections.commercialClosings = { payload: encodeSectionPayload(next), revision };
}

function legacyItem(item, index) {
  if (typeof item !== "string") return item;
  return { id: `legada-${index}-${item}`, pendingId: "", title: item, createdAt: new Date().toISOString(), actions: [] };
}

function nucleusAllowed(user, nucleus) {
  const value = String(nucleus || "").trim();
  return !value || value === String(user.nucleus || "").trim();
}

async function mergeCollection(name, patch, user) {
  const isAdmin = user.role === "admin";
  const upserts = (Array.isArray(patch?.upserts) ? patch.upserts : [])
    .filter((item) => item && typeof item === "object" && typeof item.id === "string" && item.id);
  const removed = (Array.isArray(patch?.removed) ? patch.removed : []).map(String);
  if (upserts.length + removed.length > maxPatchItems) throw new HttpError(413, "Alterações demais em um único envio.");
  if (!isAdmin && removed.length) throw new HttpError(403, "Somente administradores podem excluir registros.");

  for (let attempt = 0; attempt < 5; attempt += 1) {
    const current = await readSection(name);
    const items = (Array.isArray(current?.value) ? current.value : []).map(legacyItem);
    const byId = new Map(items.filter((item) => item && item.id).map((item) => [String(item.id), item]));
    for (const id of removed) byId.delete(id);
    for (const item of upserts) {
      const id = String(item.id);
      const previous = byId.get(id);
      if (name === "auditEvents") {
        // Auditoria só recebe eventos novos, e o autor é sempre quem está logado.
        if (previous) continue;
        const createdAt = Number.isNaN(Date.parse(item.createdAt)) ? new Date().toISOString() : item.createdAt;
        byId.set(id, { ...item, actor: user.name || user.username, createdAt });
        continue;
      }
      if (name === "tasks" && !isAdmin && (!nucleusAllowed(user, previous?.nucleus) || !nucleusAllowed(user, item.nucleus))) {
        throw new HttpError(403, "Seu perfil só pode alterar tarefas do próprio núcleo.");
      }
      byId.set(id, item);
    }
    let next = [...byId.values()];
    if (name === "auditEvents") {
      next = next.sort((left, right) => String(right.createdAt).localeCompare(String(left.createdAt))).slice(0, auditLimit);
    }
    if (name === "importHistory") {
      next = next.sort((left, right) => String(right.importedAt || "").localeCompare(String(left.importedAt || ""))).slice(0, importHistoryLimit);
    }
    const revision = await writeSection(name, next, current ? current.revision : null);
    if (revision) return { revision, items: next };
  }
  throw new HttpError(503, "A base está recebendo muitas alterações ao mesmo tempo. Tente novamente.");
}

// Soma as chaves enviadas (fonte → conteúdo) à versão atual da seção.
export async function mergeKeyedSection(name, patch) {
  const upsertsIn = patch?.upserts && typeof patch.upserts === "object" && !Array.isArray(patch.upserts) ? patch.upserts : {};
  const removed = (Array.isArray(patch?.removed) ? patch.removed : []).map(String);
  if (Object.keys(upsertsIn).length + removed.length > maxKeyedItems) throw new HttpError(413, "Alterações demais em um único envio.");
  const upserts = {};
  for (const [key, payload] of Object.entries(upsertsIn)) {
    let value;
    try {
      value = decodeSectionPayload(payload);
    } catch {
      throw new HttpError(400, `Não foi possível ler ${key} em ${name}.`);
    }
    if (value === undefined) throw new HttpError(400, `${key} sem conteúdo em ${name}.`);
    upserts[key] = value;
  }
  const changes = name === "datasets" ? compactDatasets(upserts).datasets : upserts;
  for (let attempt = 0; attempt < 6; attempt += 1) {
    const current = await readSection(name);
    const value = current?.value && typeof current.value === "object" && !Array.isArray(current.value) ? current.value : {};
    const next = { ...value, ...changes };
    for (const key of removed) delete next[key];
    const revision = await writeSection(name, next, current ? current.revision : null);
    if (revision) return revision;
  }
  throw new HttpError(503, "A base está recebendo muitas alterações ao mesmo tempo. Tente novamente.");
}

async function readHandler(user, response) {
  const sections = await readWorkspaceSections();
  await seedLegacyCommercialClosings(sections);
  const isAdmin = user.role === "admin";
  const payloads = {};
  const revisions = {};
  for (const [name, section] of Object.entries(sections)) {
    revisions[name] = section.revision;
    payloads[name] = !isAdmin && operatorSanitizedSections.has(name)
      ? encodeSectionPayload(sanitizeForOperator(name, decodeSectionPayload(section.payload)))
      : section.payload;
  }
  const legacyChangedAt = isAdmin ? await legacyDivergence() : null;
  return response.status(200).json({ sections: payloads, revisions, legacyChangedAt });
}

async function writeHandler(user, request, response) {
  const body = request.body || {};
  if (body.payload && !body.sections && !body.collections && !body.keyed) {
    // Abas abertas antes desta versão enviavam a base inteira e apagariam alterações de outras pessoas.
    return sendError(response, 409, "A plataforma foi atualizada. Recarregue a página para continuar salvando.");
  }
  const isAdmin = user.role === "admin";
  const sectionsIn = body.sections && typeof body.sections === "object" ? body.sections : {};
  const collectionsIn = body.collections && typeof body.collections === "object" ? body.collections : {};
  const keyedIn = body.keyed && typeof body.keyed === "object" ? body.keyed : {};
  for (const name of Object.keys(keyedIn)) {
    if (!keyedSections.has(name)) throw new HttpError(400, `Seção inválida: ${name}.`);
    if (!isAdmin) throw new HttpError(403, "Seu perfil pode registrar tarefas, mas não alterar a base operacional.");
    if (sectionsIn[name] !== undefined) throw new HttpError(400, `Seção ${name} enviada duas vezes.`);
  }

  const sectionWrites = [];
  for (const [name, entry] of Object.entries(sectionsIn)) {
    // importHistory segue aceito inteiro para abas abertas antes de virar coleção.
    if (!workspaceSections.includes(name) || (collectionSections.has(name) && name !== "importHistory")) throw new HttpError(400, `Seção inválida: ${name}.`);
    if (!isAdmin) throw new HttpError(403, "Seu perfil pode registrar tarefas, mas não alterar a base operacional.");
    let value;
    try {
      value = decodeSectionPayload(entry?.data);
    } catch {
      throw new HttpError(400, `Não foi possível ler a seção ${name}.`);
    }
    if (value === undefined) throw new HttpError(400, `Seção ${name} sem conteúdo.`);
    if (name === "datasets") value = compactDatasets(value).datasets;
    sectionWrites.push({ name, value, base: entry?.base ?? null });
  }
  for (const name of Object.keys(collectionsIn)) {
    if (!collectionSections.has(name)) throw new HttpError(400, `Coleção inválida: ${name}.`);
    if (!isAdmin && !operatorWritableCollections.has(name)) throw new HttpError(403, "Alteração não permitida para este perfil.");
  }

  const revisions = {};
  const conflicts = [];
  const collections = {};
  for (const { name, value, base } of sectionWrites) {
    const revision = await writeSection(name, value, base);
    if (revision) revisions[name] = revision;
    else conflicts.push(name);
  }
  for (const [name, patch] of Object.entries(keyedIn)) {
    revisions[name] = await mergeKeyedSection(name, patch);
  }
  for (const [name, patch] of Object.entries(collectionsIn)) {
    const result = await mergeCollection(name, patch, user);
    revisions[name] = result.revision;
    collections[name] = result.items;
  }
  if (conflicts.length) {
    return response.status(409).json({
      error: "Outra pessoa alterou esta parte da base enquanto você editava.",
      conflicts,
      revisions,
      collections,
    });
  }
  return response.status(200).json({ ok: true, revisions, collections });
}

export default async function handler(request, response) {
  try {
    response.setHeader("Cache-Control", "no-store");
    const user = await currentUser(request);
    if (!user) return sendError(response, 401, "Sessão expirada. Entre novamente.");
    if (request.method === "GET") return await readHandler(user, response);
    if (request.method === "PUT") return await writeHandler(user, request, response);
    response.setHeader("Allow", "GET, PUT");
    return sendError(response, 405, "Método não permitido.");
  } catch (error) {
    if (error instanceof HttpError) return sendError(response, error.status, error.message);
    console.error("Workspace failure", error);
    return sendError(response, 500, "Não foi possível acessar a carga central.");
  }
}
