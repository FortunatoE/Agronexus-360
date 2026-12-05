import { normalizeRole, parseTabs } from "../lib/feature-access.mjs";
import { neon } from "@neondatabase/serverless";
import { createHash, randomBytes, scrypt as scryptCallback, timingSafeEqual } from "node:crypto";
import { promisify } from "node:util";
import { gunzipSync, gzipSync } from "node:zlib";
import { pendingOrderDetailFields, pendingOrderQuantityAliases } from "../lib/pending-order-fields.mjs";
import { sapItemHeaders, sapLotHeaders, sapOrderHeaders, sapTransitDestinationHeaders, sapTransitQuantityHeaders, sapTransitSupplierHeaders, sapUnitHeaders } from "../lib/sap-logistics-fields.mjs";

const scrypt = promisify(scryptCallback);
let schemaReady;

export function sql() {
  if (!process.env.DATABASE_URL) throw new Error("DATABASE_URL não está configurada.");
  return neon(process.env.DATABASE_URL);
}

export async function ensureSchema() {
  if (!schemaReady) schemaReady = (async () => {
    const db = sql();
    await db`CREATE TABLE IF NOT EXISTS agronexus_users (
      id TEXT PRIMARY KEY,
      username TEXT UNIQUE NOT NULL,
      display_name TEXT NOT NULL,
      role TEXT NOT NULL DEFAULT 'viewer',
      nucleus TEXT NOT NULL DEFAULT '',
      password_hash TEXT NOT NULL,
      password_salt TEXT NOT NULL,
      created_at TIMESTAMPTZ NOT NULL DEFAULT NOW()
    )`;
    await db`CREATE TABLE IF NOT EXISTS agronexus_sessions (
      token_hash TEXT PRIMARY KEY,
      user_id TEXT NOT NULL REFERENCES agronexus_users(id) ON DELETE CASCADE,
      expires_at TIMESTAMPTZ NOT NULL,
      created_at TIMESTAMPTZ NOT NULL DEFAULT NOW()
    )`;
    await db`CREATE TABLE IF NOT EXISTS agronexus_workspaces (
      user_id TEXT PRIMARY KEY REFERENCES agronexus_users(id) ON DELETE CASCADE,
      payload JSONB NOT NULL,
      updated_at TIMESTAMPTZ NOT NULL DEFAULT NOW()
    )`;
    await db`CREATE TABLE IF NOT EXISTS agronexus_platform_workspace (
      workspace_key TEXT PRIMARY KEY,
      payload JSONB NOT NULL,
      updated_at TIMESTAMPTZ NOT NULL DEFAULT NOW()
    )`;
    await db`ALTER TABLE agronexus_users ADD COLUMN IF NOT EXISTS nucleus TEXT NOT NULL DEFAULT ''`;
    // Guias que o usuário pode ver (JSON); vazio = todas as do perfil.
    await db`ALTER TABLE agronexus_users ADD COLUMN IF NOT EXISTS tabs TEXT NOT NULL DEFAULT '[]'`;
    // Senha temporária (gerada pelo administrador) precisa ser trocada no próximo acesso.
    await db`ALTER TABLE agronexus_users ADD COLUMN IF NOT EXISTS must_change_password BOOLEAN NOT NULL DEFAULT FALSE`;
    // Pedido de nova senha feito na tela de login ("Esqueci minha senha"), atendido pelo administrador.
    await db`ALTER TABLE agronexus_users ADD COLUMN IF NOT EXISTS reset_requested_at TIMESTAMPTZ`;
    await db`ALTER TABLE agronexus_platform_workspace ADD COLUMN IF NOT EXISTS revision BIGINT NOT NULL DEFAULT 1`;
    await db`CREATE TABLE IF NOT EXISTS agronexus_login_attempts (
      attempt_key TEXT PRIMARY KEY,
      failures INT NOT NULL DEFAULT 0,
      window_started_at TIMESTAMPTZ NOT NULL DEFAULT NOW(),
      locked_until TIMESTAMPTZ
    )`;
  })().catch((error) => {
    schemaReady = undefined;
    throw error;
  });
  return schemaReady;
}

export function normalizeUsername(value) {
  return String(value || "").trim().toLowerCase().replace(/\s+/g, "");
}

export async function passwordRecord(password) {
  const salt = randomBytes(16).toString("base64url");
  const hash = await scrypt(String(password), salt, 64);
  return { passwordHash: Buffer.from(hash).toString("base64url"), passwordSalt: salt };
}

// Usado quando o login não existe: o scrypt roda do mesmo jeito, para que o tempo
// de resposta não revele quais logins estão cadastrados.
const decoyCredential = {
  password_salt: "agronexus-decoy-salt",
  password_hash: Buffer.alloc(64).toString("base64url"),
};

export async function passwordMatches(password, user) {
  const credential = user || decoyCredential;
  const hash = await scrypt(String(password), credential.password_salt, 64);
  if (!user) return false;
  const expected = Buffer.from(user.password_hash, "base64url");
  const received = Buffer.from(hash);
  return expected.length === received.length && timingSafeEqual(expected, received);
}

export function publicUser(user) {
  return {
    id: user.id,
    username: user.username,
    name: user.display_name,
    role: user.role,
    nucleus: user.nucleus || "",
    tabs: parseTabs(user.tabs),
    mustChangePassword: Boolean(user.must_change_password),
  };
}

// Senha temporária fácil de ditar: sem caracteres parecidos (0/O, 1/l/I).
export function temporaryPassword() {
  const alphabet = "ABCDEFGHJKMNPQRSTUVWXYZabcdefghjkmnpqrstuvwxyz23456789";
  const bytes = randomBytes(10);
  const chars = [...bytes].map((byte) => alphabet[byte % alphabet.length]).join("");
  return `${chars.slice(0, 5)}-${chars.slice(5)}`;
}

export function passwordProblem(password) {
  const value = String(password || "");
  if (value.length < 8) return "A senha precisa ter pelo menos 8 caracteres.";
  if (value.length > 128) return "A senha pode ter no máximo 128 caracteres.";
  if (!/[A-Za-z]/.test(value) || !/\d/.test(value)) return "Use letras e números na senha.";
  return "";
}

export async function findUser(username) {
  await ensureSchema();
  const rows = await sql()`SELECT * FROM agronexus_users WHERE username = ${normalizeUsername(username)} LIMIT 1`;
  return rows[0] || null;
}

export async function listUsers() {
  await ensureSchema();
  const rows = await sql()`SELECT id, username, display_name AS name, role, nucleus, tabs, must_change_password, reset_requested_at, created_at AS "createdAt" FROM agronexus_users ORDER BY created_at ASC`;
  return rows.map(({ must_change_password, reset_requested_at, ...row }) => ({
    ...row,
    tabs: parseTabs(row.tabs),
    mustChangePassword: Boolean(must_change_password),
    resetRequestedAt: reset_requested_at ? new Date(reset_requested_at).toISOString() : null,
  }));
}

export async function createUser({ username, name, role = "viewer", nucleus = "", password, tabs = [], mustChangePassword = true }) {
  await ensureSchema();
  const normalized = normalizeUsername(username);
  if (!normalized) throw new Error("Informe o login.");
  // Senha definida pelo administrador é sempre de primeiro acesso: o usuário escolhe a dele ao entrar.
  const initialPassword = String(password || "").trim() || temporaryPassword();
  const { passwordHash, passwordSalt } = await passwordRecord(initialPassword);
  const id = `usr_${randomBytes(12).toString("base64url")}`;
  const rows = await sql()`INSERT INTO agronexus_users (id, username, display_name, role, nucleus, tabs, password_hash, password_salt, must_change_password)
    VALUES (${id}, ${normalized}, ${String(name || normalized).trim()}, ${normalizeRole(role)}, ${String(nucleus || "").trim()}, ${JSON.stringify(parseTabs(tabs))}, ${passwordHash}, ${passwordSalt}, ${Boolean(mustChangePassword)})
    RETURNING id, username, display_name, role, nucleus, tabs, must_change_password`;
  return { user: publicUser(rows[0]), temporaryPassword: initialPassword };
}

async function administratorCount() {
  const rows = await sql()`SELECT COUNT(*)::int AS count FROM agronexus_users WHERE role = 'admin'`;
  return Number(rows[0]?.count || 0);
}

export async function updateUser({ id, username, name, password, role, nucleus = "", tabs = [] }) {
  await ensureSchema();
  const current = await sql()`SELECT * FROM agronexus_users WHERE id = ${String(id || "")} LIMIT 1`;
  const target = current[0];
  if (!target) throw new Error("Usuário não encontrado.");
  const nextRole = normalizeRole(role);
  if (target.role === "admin" && nextRole !== "admin" && await administratorCount() <= 1) throw new Error("Mantenha pelo menos um administrador ativo.");
  const normalized = normalizeUsername(username);
  if (!normalized) throw new Error("Informe o login.");
  const nextPassword = String(password || "").trim();
  const credential = nextPassword ? await passwordRecord(nextPassword) : null;
  const rows = await sql()`UPDATE agronexus_users
    SET username = ${normalized}, display_name = ${String(name || normalized).trim() || normalized}, role = ${nextRole}, nucleus = ${String(nucleus || "").trim()}, tabs = ${JSON.stringify(parseTabs(tabs))},
      password_hash = COALESCE(${credential?.passwordHash || null}, password_hash),
      password_salt = COALESCE(${credential?.passwordSalt || null}, password_salt),
      must_change_password = must_change_password OR ${Boolean(credential)},
      reset_requested_at = CASE WHEN ${Boolean(credential)} THEN NULL ELSE reset_requested_at END
    WHERE id = ${target.id}
    RETURNING id, username, display_name, role, nucleus, tabs, must_change_password`;
  // Senha nova encerra as sessões abertas com a senha antiga.
  if (credential) await sql()`DELETE FROM agronexus_sessions WHERE user_id = ${target.id}`;
  return publicUser(rows[0]);
}

// Administrador gera uma senha temporária: encerra as sessões, atende o pedido e exige troca no acesso.
export async function resetUserPassword(id) {
  await ensureSchema();
  const password = temporaryPassword();
  const { passwordHash, passwordSalt } = await passwordRecord(password);
  const rows = await sql()`UPDATE agronexus_users
    SET password_hash = ${passwordHash}, password_salt = ${passwordSalt}, must_change_password = TRUE, reset_requested_at = NULL
    WHERE id = ${String(id || "")}
    RETURNING id, username, display_name, role, nucleus, tabs, must_change_password`;
  if (!rows[0]) throw new Error("Usuário não encontrado.");
  await sql()`DELETE FROM agronexus_sessions WHERE user_id = ${rows[0].id}`;
  return { user: publicUser(rows[0]), temporaryPassword: password };
}

// O próprio usuário define a senha dele (obrigatório depois de uma senha temporária).
export async function changeOwnPassword(request, { currentPassword, newPassword }) {
  const user = await currentUser(request, { allowPendingPassword: true });
  if (!user) throw Object.assign(new Error("Sessão expirada. Entre novamente."), { status: 401 });
  const rows = await sql()`SELECT * FROM agronexus_users WHERE id = ${user.id} LIMIT 1`;
  const record = rows[0];
  if (!record) throw Object.assign(new Error("Sessão expirada. Entre novamente."), { status: 401 });
  if (!record.must_change_password && !(await passwordMatches(String(currentPassword || ""), record))) {
    throw Object.assign(new Error("Senha atual incorreta."), { status: 400 });
  }
  const problem = passwordProblem(newPassword);
  if (problem) throw Object.assign(new Error(problem), { status: 400 });
  if (await passwordMatches(String(newPassword), record)) {
    throw Object.assign(new Error("Escolha uma senha diferente da senha temporária."), { status: 400 });
  }
  const { passwordHash, passwordSalt } = await passwordRecord(String(newPassword));
  const updated = await sql()`UPDATE agronexus_users
    SET password_hash = ${passwordHash}, password_salt = ${passwordSalt}, must_change_password = FALSE, reset_requested_at = NULL
    WHERE id = ${record.id}
    RETURNING id, username, display_name, role, nucleus, tabs, must_change_password`;
  // Mantém só a sessão atual: outras sessões abertas com a senha antiga são encerradas.
  const token = cookieValue(request, "agronexus_session");
  await sql()`DELETE FROM agronexus_sessions WHERE user_id = ${record.id} AND token_hash <> ${token ? tokenHash(token) : ""}`;
  return publicUser(updated[0]);
}

// "Esqueci minha senha": registra o pedido para o administrador. A resposta é sempre a mesma,
// exista ou não o login, para não revelar quais logins existem.
export async function requestPasswordReset(username) {
  await ensureSchema();
  const normalized = normalizeUsername(username);
  if (!normalized) return;
  await sql()`UPDATE agronexus_users SET reset_requested_at = NOW()
    WHERE username = ${normalized} AND (reset_requested_at IS NULL OR reset_requested_at < NOW() - INTERVAL '10 minutes')`;
}

export async function clearPasswordResetRequest(id) {
  await ensureSchema();
  await sql()`UPDATE agronexus_users SET reset_requested_at = NULL WHERE id = ${id}`;
}

export async function pendingPasswordResets() {
  await ensureSchema();
  const rows = await sql()`SELECT COUNT(*)::int AS count FROM agronexus_users WHERE reset_requested_at IS NOT NULL`;
  return Number(rows[0]?.count || 0);
}

const loginPolicy = {
  user: { maxFailures: 5, windowMinutes: 15, lockMinutes: 15 },
  ip: { maxFailures: 30, windowMinutes: 15, lockMinutes: 15 },
};

export function clientAddress(request) {
  const forwarded = String(request.headers?.["x-forwarded-for"] || "").split(",")[0].trim();
  return String(request.headers?.["x-real-ip"] || forwarded || "desconhecido");
}

function attemptKeys(username, address) {
  return [
    { key: `user:${normalizeUsername(username)}`, policy: loginPolicy.user },
    { key: `ip:${address}`, policy: loginPolicy.ip },
  ];
}

// Segundos até o desbloqueio, ou 0 quando a tentativa pode seguir.
export async function loginLockSeconds(username, address) {
  await ensureSchema();
  const keys = attemptKeys(username, address).map(({ key }) => key);
  const rows = await sql()`SELECT CEIL(EXTRACT(EPOCH FROM (MAX(locked_until) - NOW())))::int AS seconds
    FROM agronexus_login_attempts WHERE attempt_key = ANY(${keys}) AND locked_until > NOW()`;
  return Math.max(0, Number(rows[0]?.seconds || 0));
}

export async function recordLoginFailure(username, address) {
  await ensureSchema();
  const db = sql();
  for (const { key, policy } of attemptKeys(username, address)) {
    await db`INSERT INTO agronexus_login_attempts AS a (attempt_key, failures, window_started_at)
      VALUES (${key}, 1, NOW())
      ON CONFLICT (attempt_key) DO UPDATE SET
        failures = CASE WHEN a.window_started_at < NOW() - make_interval(mins => ${policy.windowMinutes}) THEN 1 ELSE a.failures + 1 END,
        window_started_at = CASE WHEN a.window_started_at < NOW() - make_interval(mins => ${policy.windowMinutes}) THEN NOW() ELSE a.window_started_at END`;
    await db`UPDATE agronexus_login_attempts
      SET locked_until = NOW() + make_interval(mins => ${policy.lockMinutes}), failures = 0, window_started_at = NOW()
      WHERE attempt_key = ${key} AND failures >= ${policy.maxFailures}`;
  }
}

export async function clearLoginFailures(username) {
  await ensureSchema();
  await sql()`DELETE FROM agronexus_login_attempts WHERE attempt_key = ${`user:${normalizeUsername(username)}`}`;
}

export async function deleteUser(id, requesterId) {
  await ensureSchema();
  const current = await sql()`SELECT id, role FROM agronexus_users WHERE id = ${String(id || "")} LIMIT 1`;
  const target = current[0];
  if (!target) throw new Error("Usuário não encontrado.");
  if (target.id === requesterId) throw new Error("Use outro administrador para excluir esta conta.");
  if (target.role === "admin" && await administratorCount() <= 1) throw new Error("Não é possível excluir o último administrador.");
  await sql()`DELETE FROM agronexus_users WHERE id = ${target.id}`;
}

function cookieValue(request, key) {
  const values = String(request.headers?.cookie || "").split(";").map((item) => item.trim());
  return values.find((item) => item.startsWith(`${key}=`))?.slice(key.length + 1) || "";
}

function tokenHash(token) {
  return createHash("sha256").update(token).digest("base64url");
}

// Com senha temporária pendente, as APIs não reconhecem a sessão (só a troca de senha e o
// próprio /api/auth, que passam allowPendingPassword).
export async function currentUser(request, { allowPendingPassword = false } = {}) {
  await ensureSchema();
  const token = cookieValue(request, "agronexus_session");
  if (!token) return null;
  const rows = await sql()`SELECT u.id, u.username, u.display_name, u.role, u.nucleus, u.tabs, u.must_change_password FROM agronexus_sessions s
    JOIN agronexus_users u ON u.id = s.user_id
    WHERE s.token_hash = ${tokenHash(token)} AND s.expires_at > NOW() LIMIT 1`;
  if (!rows[0]) return null;
  if (rows[0].must_change_password && !allowPendingPassword) return null;
  return publicUser(rows[0]);
}

export async function createSession(response, userId) {
  await ensureSchema();
  const token = randomBytes(32).toString("base64url");
  const expiresAt = new Date(Date.now() + 1000 * 60 * 60 * 12).toISOString();
  await sql()`DELETE FROM agronexus_sessions WHERE expires_at < NOW()`;
  await sql()`INSERT INTO agronexus_sessions (token_hash, user_id, expires_at) VALUES (${tokenHash(token)}, ${userId}, ${expiresAt})`;
  response.setHeader("Set-Cookie", `agronexus_session=${token}; HttpOnly; Secure; SameSite=Lax; Path=/; Max-Age=43200`);
}

export async function clearSession(request, response) {
  const token = cookieValue(request, "agronexus_session");
  if (token) {
    await ensureSchema();
    await sql()`DELETE FROM agronexus_sessions WHERE token_hash = ${tokenHash(token)}`;
  }
  response.setHeader("Set-Cookie", "agronexus_session=; HttpOnly; Secure; SameSite=Lax; Path=/; Max-Age=0");
}

const compactSources = {
  planejamento: { product: ["Produto", "Material planejado", "Produto planejado", "Texto material", "Descrição material", "Descricao material"], quantity: ["Qtde. talhão", "Qtde talhão", "Volume ajustado (produto) padrão", "Quantidade"] },
  execucao: { product: ["Produto", "Material planejado", "Produto planejado", "Texto material", "Descrição material", "Descricao material"], quantity: ["Quantidade"] },
  consumo: { product: ["Texto material", "Texto breve material", "INSUMO", "Descrição material", "Descricao material", "Produto"], quantity: ["Qtd.retirada", "Qtd retirada", "Quantidade", "Saldo ajustado"] },
  estoque: { product: ["Texto breve material", "INSUMO", "Descrição material", "Descricao material", "Produto"], quantity: ["Util.livre", "Utilização livre", "Utiliza��o livre", "Utilizacao livre", "Saldo ajustado", "Estoque"] },
  estoqueMb52: { product: ["Texto breve material", "INSUMO", "Descrição material", "Descricao material", "Produto"], quantity: ["Util.livre", "Utilização livre", "Utiliza��o livre", "Utilizacao livre", "Saldo ajustado", "Estoque"] },
  transito: { product: ["Texto breve material", "INSUMO", "Descrição material", "Descricao material", "Produto"], quantity: sapTransitQuantityHeaders },
  pedidos: { product: ["Descrição Material", "Descricao Material", "Produto solicitado", "Material solicitado", "Texto material", "Texto breve material"], quantity: pendingOrderQuantityAliases },
};

function compactHeader(value) {
  return String(value ?? "").normalize("NFD").replace(/[\u0300-\u036f]/g, "").replace(/\uFFFD/g, "").toUpperCase().replace(/[^A-Z0-9]/g, "");
}

function compactRawValue(values, aliases) {
  for (const alias of aliases) {
    const candidate = compactHeader(alias);
    const exact = values.get(candidate);
    if (exact !== undefined && exact !== null && (typeof exact === "number" || String(exact).trim())) return exact;
    if (candidate.length > 7) {
      for (const [current, value] of values) {
        if (current.startsWith(candidate) && value !== undefined && value !== null && (typeof value === "number" || String(value).trim())) return value;
      }
    }
  }
  return undefined;
}

function compactRow(row, source) {
  if (!row || typeof row !== "object" || row._c === 1) return row;
  const values = new Map(Object.entries(row).map(([header, value]) => [compactHeader(header), value]));
  const compact = { _c: 1 };
  const assign = (key, ...aliases) => {
    const value = compactRawValue(values, aliases);
    if (value !== undefined) compact[key] = value;
  };
  const config = compactSources[source];
  assign("s", "Status", "Situação", "Situacao");
  assign("cl", "Classificação", "Classificacao", "Classificac�o", "Tipo");
  assign("p", ...config.product);
  assign("q", ...config.quantity);
  assign("aq", "Volume ajustado (produto) padrão", "Volume ajustado (produto) padrao");
  assign("c", "Material", "Código material", "Codigo material", "MAT");
  assign("w", "WBS element", "WBS", "Elemento PEP", "Elemento WBS", "Def.proj.", "Def proj", "Projeto");
  assign("ce", "Cen.", "Centro", "CEN", "Fazenda", "Nome Fazenda"); assign("t", "Talhao", "Talhão"); assign("cu", "Cultura", "Cultura 1"); assign("cy", "Ciclo Plantio", "Ciclo"); assign("n", "Nucleo", "Núcleo");
  assign("d", "Dep.", "Depósito", "Deposito", "DEP"); assign("op", "Nome Est.Esp.", "Nome Est Esp", "Armazém", "Armazem"); assign("ct", "Local Est.Esp.", "Local Est Esp", "Cidade");
  assign("dg", "DiagRede", "Diagrama"); assign("ta", "Tar.", "Operação", "Operacao", "Operações", "Operacoes", "Descr. Operação", "Descr Operação"); assign("ac", "Atividade");
  assign("pa", "Área executar (HA)", "Area executar (HA)", "HA_plantio", "HA plantio", "HA_talhao", "HA talhão"); assign("aa", "Área Executada", "Area Executada", "Qtde. executada");
  assign("pd", "Data de plantio", "Data Plantio", "Dt. Plantio", "Dt Plantio", "DT_Plantio", "DATA_PLANTIO", "Plantio"); assign("nq", "Qtd.necess.", "Qtd necess.", "Quantidade necessária", "Quantidade necessaria");
  assign("ad", "DT_Aplicacao", "Data prevista", "Data planejada", "Data aplicação", "Data"); assign("rd", "DtRemPed", "Dt. Rem. Ped", "Data remessa", "Previsão de utilização", "Previsao de utilizacao");
  assign("or", "Pedido", "Nº pedido", "No pedido", "Documento", "Doc. compra", "Solicitação", "Solicitacao"); assign("ex", "Dt. Validade", "Dt Validade", "Data de validade", "Data Validade", "Validade");
  assign("va", "Valor total", "Valor Total", "Valor", "Val. total", "Valor estoque"); assign("el", "Eliminado?", "Eliminado", "Cancelado");
  if (["estoque", "estoqueMb52", "transito", "pedidos"].includes(source)) assign("um", ...sapUnitHeaders);
  if (source === "estoque" || source === "estoqueMb52") assign("lot", ...sapLotHeaders);
  if (source === "transito") {
    assign("or", ...sapOrderHeaders);
    assign("oi", ...sapItemHeaders);
    assign("tc", ...sapTransitDestinationHeaders);
    assign("sc", ...sapTransitSupplierHeaders);
  }
  if (source === "pedidos") {
    assign("or", ...sapOrderHeaders);
    for (const { key, aliases } of Object.values(pendingOrderDetailFields)) assign(key, ...aliases);
  }
  return compact;
}

// A base operacional é gravada em seções independentes, cada uma com um número
// de revisão. Assim, salvar uma tarefa não reescreve as planilhas e duas pessoas
// editando ao mesmo tempo não apagam o trabalho uma da outra: a gravação só é
// aceita quando parte da revisão atual daquela seção.
export const workspaceSections = [
  "bundle", "datasets", "dimensionPremises", "imports", "importHistory", "auditEvents",
  "premises", "tasks", "logistics", "commercialClosings", "emailSettings", "dashboardSettings",
];
// O prefixo tem versão. As linhas "section:*" criadas no teste de 25/11/2026
// ficaram desatualizadas (a produção voltou a gravar em "operacional"), por isso
// são ignoradas: a migração parte sempre da linha "operacional" mais recente.
const sectionPrefix = "v2:section:";
const migrationMarkerKey = "v2:meta";
const legacyWorkspaceKey = "operacional";
let migrationReady;

export function decodeSectionPayload(payload) {
  if (!payload || typeof payload !== "object") return undefined;
  if (payload.encoding === "gzip-base64" && typeof payload.data === "string") {
    // "base64" aceita tanto o alfabeto padrão (navegador) quanto o URL-safe (API).
    return JSON.parse(gunzipSync(Buffer.from(payload.data, "base64")).toString("utf8"));
  }
  if (payload.encoding === "json") return payload.data;
  return undefined;
}

export function encodeSectionPayload(value) {
  return { encoding: "gzip-base64", data: gzipSync(JSON.stringify(value ?? null)).toString("base64url") };
}

export function compactDatasets(datasets) {
  if (!datasets || typeof datasets !== "object") return { changed: false, datasets };
  let changed = false;
  const next = {};
  for (const [source, rows] of Object.entries(datasets)) {
    if (!Array.isArray(rows) || !compactSources[source]) { next[source] = rows; continue; }
    const isCompact = rows.every((row) => row && typeof row === "object" && row._c === 1);
    next[source] = isCompact ? rows : rows.map((row) => compactRow(row, source));
    changed ||= !isCompact;
  }
  return { changed, datasets: changed ? next : datasets };
}

async function migrateLegacyWorkspace() {
  const db = sql();
  const marker = await db`SELECT 1 FROM agronexus_platform_workspace WHERE workspace_key = ${migrationMarkerKey} LIMIT 1`;
  if (marker.length) return;
  const rows = await db`SELECT payload, updated_at::text AS "updatedAt" FROM agronexus_platform_workspace WHERE workspace_key = ${legacyWorkspaceKey} LIMIT 1`;
  let workspace = {};
  if (rows[0]) {
    // Se a base antiga não puder ser lida, a migração falha por inteiro: melhor um
    // erro visível do que abrir a plataforma vazia.
    workspace = decodeSectionPayload(rows[0].payload) ?? rows[0].payload;
    if (!workspace || typeof workspace !== "object") throw new Error("A base operacional antiga está em formato desconhecido.");
  }
  const insert = (key, payload) => db`INSERT INTO agronexus_platform_workspace (workspace_key, payload, revision, updated_at)
    VALUES (${key}, ${JSON.stringify(payload)}::jsonb, 1, NOW())
    ON CONFLICT (workspace_key) DO NOTHING`;
  const statements = [];
  for (const name of workspaceSections) {
    if (workspace[name] === undefined) continue;
    const value = name === "datasets" ? compactDatasets(workspace[name]).datasets : workspace[name];
    statements.push(insert(sectionPrefix + name, encodeSectionPayload(value)));
  }
  statements.push(insert(migrationMarkerKey, { legacyUpdatedAt: rows[0]?.updatedAt ?? null, migratedAt: new Date().toISOString() }));
  // Tudo ou nada: ninguém enxerga uma base pela metade. A linha antiga permanece intacta.
  await db.transaction(statements);
}

// Indica que uma versão antiga do site (rollback ou preview antigo no mesmo banco)
// gravou em "operacional" depois da migração. Nada é sobrescrito automaticamente;
// o administrador é avisado para decidir.
export async function legacyDivergence() {
  await ensureWorkspaceReady();
  const rows = await sql()`SELECT l.updated_at AS "changedAt"
    FROM agronexus_platform_workspace l
    JOIN agronexus_platform_workspace m ON m.workspace_key = ${migrationMarkerKey}
    WHERE l.workspace_key = ${legacyWorkspaceKey}
      AND l.updated_at > COALESCE((m.payload->>'legacyUpdatedAt')::timestamptz, m.updated_at)
    LIMIT 1`;
  return rows[0]?.changedAt ?? null;
}

async function ensureWorkspaceReady() {
  await ensureSchema();
  if (!migrationReady) migrationReady = migrateLegacyWorkspace().catch((error) => {
    migrationReady = undefined;
    throw error;
  });
  return migrationReady;
}

export async function readWorkspaceSections() {
  await ensureWorkspaceReady();
  const rows = await sql()`SELECT workspace_key, payload, revision::text AS revision FROM agronexus_platform_workspace
    WHERE workspace_key LIKE ${`${sectionPrefix}%`}`;
  const sections = {};
  for (const row of rows) {
    const name = row.workspace_key.slice(sectionPrefix.length);
    if (workspaceSections.includes(name)) sections[name] = { payload: row.payload, revision: row.revision };
  }
  return sections;
}

// Leitura de algumas seções já decodificadas (usada pelas transferências).
export async function readWorkspaceValues(names) {
  const entries = await Promise.all(names.map(async (name) => [name, (await readSection(name))?.value]));
  return Object.fromEntries(entries.filter(([, value]) => value !== undefined));
}

export async function readSection(name) {
  await ensureWorkspaceReady();
  const rows = await sql()`SELECT payload, revision::text AS revision FROM agronexus_platform_workspace
    WHERE workspace_key = ${sectionPrefix + name} LIMIT 1`;
  if (!rows[0]) return null;
  return { value: decodeSectionPayload(rows[0].payload), revision: rows[0].revision };
}

// Retorna a nova revisão, ou null quando a seção mudou desde `baseRevision`.
export async function writeSection(name, value, baseRevision) {
  await ensureWorkspaceReady();
  const db = sql();
  const key = sectionPrefix + name;
  const payload = JSON.stringify(encodeSectionPayload(value));
  if (baseRevision === null || baseRevision === undefined || baseRevision === "") {
    const inserted = await db`INSERT INTO agronexus_platform_workspace (workspace_key, payload, revision, updated_at)
      VALUES (${key}, ${payload}::jsonb, 1, NOW())
      ON CONFLICT (workspace_key) DO NOTHING
      RETURNING revision::text AS revision`;
    return inserted[0]?.revision ?? null;
  }
  if (!/^\d+$/.test(String(baseRevision))) return null;
  const rows = await db`UPDATE agronexus_platform_workspace
    SET payload = ${payload}::jsonb, revision = revision + 1, updated_at = NOW()
    WHERE workspace_key = ${key} AND revision = ${String(baseRevision)}::bigint
    RETURNING revision::text AS revision`;
  return rows[0]?.revision ?? null;
}

export function sendError(response, status, error) {
  return response.status(status).json({ error });
}
