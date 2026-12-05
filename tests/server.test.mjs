// Testes das APIs contra um Postgres real, usando apenas tabelas temporárias e
// dados fictícios. Defina TEST_DATABASE_URL para executar (veja docs/TESTES.md).
import assert from "node:assert/strict";
import { randomBytes } from "node:crypto";
import { after, before, test } from "node:test";
import { openTemporaryDatabase } from "./support/temp-neon.mjs";

const connectionString = process.env.TEST_DATABASE_URL;
const skip = connectionString ? false : "TEST_DATABASE_URL não definida";

let database, core, auth, workspace, transfers, admin, operator;
const password = randomBytes(12).toString("base64url");

function call(handler, { method = "GET", body, user, query = {}, headers = {} } = {}) {
  return new Promise((resolve, reject) => {
    const response = {
      headers: {},
      statusCode: 200,
      setHeader(key, value) { this.headers[key] = value; },
      status(code) { this.statusCode = code; return this; },
      json(payload) { resolve({ status: this.statusCode, body: payload, headers: this.headers }); return this; },
      send(payload) { resolve({ status: this.statusCode, body: payload, headers: this.headers }); return this; },
    };
    const request = { method, body, query, headers: { ...(user ? { cookie: user.cookie } : {}), ...headers } };
    Promise.resolve(handler(request, response)).catch(reject);
  });
}

async function login(username, secret = password, address = "10.0.0.1") {
  return call(auth, { method: "POST", body: { username, password: secret }, headers: { "x-real-ip": address } });
}

async function signedIn(username) {
  const result = await login(username);
  assert.equal(result.status, 200);
  return { ...result.body.user, cookie: result.headers["Set-Cookie"].split(";")[0] };
}

const decode = (payload) => core.decodeSectionPayload(payload);
const encode = (value) => core.encodeSectionPayload(value);

const legacy = {
  premises: { tolerance: "5" },
  tasks: [
    { id: "t1", nucleus: "NC-NORTE", title: "A" },
    { id: "t2", nucleus: "NC-SUL", title: "B" },
  ],
  auditEvents: [],
  logistics: { drivers: [{ id: "d1", fullName: "Motorista Teste", cpf: "00000000000", phone: "000" }], trips: [] },
  commercialClosings: {
    closings: [{
      id: "c1", cycle: "Safra", culture: "Soja", active: "Ativo", product: "Produto", unit: "L",
      destination: "AAA1", totalVolume: 100, distribution: { "2026-12": 100 }, orderKey: "", orderNumber: "",
      supplier: "Fornecedor Sigiloso", paymentDue: "2027-01-01", paymentMethod: "Prazo", currency: "USD",
      unitPrice: 9.9, deliveryLocation: "Local", packaging: "20",
    }],
    annotations: [{ id: "n1", closingId: "c1", materialSent: "x" }],
  },
  bundle: { centerToNucleus: { AAA1: "NC-NORTE", BBB1: "NC-SUL" }, materials: {}, cultureToCycle: {}, conversions: {} },
  dimensionPremises: [],
  imports: {},
  datasets: { estoque: [{ _c: 1, ce: "AAA1", c: "100", p: "PRODUTO TESTE", lot: "L1", d: "D1", um: "L", q: 50 }] },
};

before(async () => {
  if (skip) return;
  database = await openTemporaryDatabase(connectionString);
  // Valor fictício de propósito: se a substituição do driver falhar, nada alcança um banco real.
  process.env.DATABASE_URL = "postgres://teste:teste@invalido.local/teste";
  core = await import("../api/_core.js");
  auth = (await import("../api/auth.js")).default;
  workspace = (await import("../api/workspace.js")).default;
  transfers = (await import("../api/transfers.js")).default;
  await core.ensureSchema();
  const sql = database.sql;
  await sql`INSERT INTO agronexus_platform_workspace (workspace_key, payload) VALUES ('operacional', ${JSON.stringify(encode(legacy))}::jsonb)`;
  // Linha velha, como as que sobraram do teste de 25/11: precisa ser ignorada.
  await sql`INSERT INTO agronexus_platform_workspace (workspace_key, payload) VALUES ('section:premises', ${JSON.stringify(encode({ tolerance: "VELHO" }))}::jsonb)`;
  await core.createUser({ username: "teste.admin", name: "Admin Teste", role: "admin", password, mustChangePassword: false });
  await core.createUser({ username: "teste.operador", name: "Operador Teste", role: "viewer", nucleus: "NC-NORTE", password, mustChangePassword: false });
  admin = await signedIn("teste.admin");
  operator = await signedIn("teste.operador");
});

after(async () => { await database?.close(); });

test("sem sessão, as APIs recusam", { skip }, async () => {
  assert.equal((await call(workspace)).status, 401);
  assert.equal((await call(transfers)).status, 401);
});

test("migração parte da base atual, ignora seções velhas e preserva a linha antiga", { skip }, async () => {
  const result = await call(workspace, { user: admin });
  assert.equal(result.status, 200);
  assert.deepEqual(decode(result.body.sections.premises), { tolerance: "5" });
  assert.equal(result.body.legacyChangedAt, null);
  const [row] = await database.sql`SELECT payload FROM agronexus_platform_workspace WHERE workspace_key = 'operacional'`;
  assert.deepEqual(decode(row.payload).premises, { tolerance: "5" });
});

test("operador recebe volumes dos fechamentos sem condições comerciais nem CPF", { skip }, async () => {
  const result = await call(workspace, { user: operator });
  const commercial = decode(result.body.sections.commercialClosings);
  const closing = commercial.closings.find((item) => item.id === "c1");
  assert.equal(closing.totalVolume, 100);
  assert.deepEqual(closing.distribution, { "2026-12": 100 });
  for (const field of ["supplier", "paymentDue", "paymentMethod", "currency", "deliveryLocation", "packaging"]) assert.equal(closing[field], "", field);
  for (const item of commercial.closings) { assert.equal(item.unitPrice, 0); assert.equal(item.supplier, ""); }
  assert.deepEqual(commercial.annotations, []);
  assert.ok(!JSON.stringify(commercial).includes("Fornecedor Sigiloso"));
  const driver = decode(result.body.sections.logistics).drivers[0];
  assert.equal(driver.cpf, undefined);
  assert.equal(driver.phone, undefined);
});

test("operador não altera a base nem tarefas de outro núcleo", { skip }, async () => {
  const section = await call(workspace, { method: "PUT", user: operator, body: { sections: { premises: { base: "1", data: encode({ tolerance: "99" }) } } } });
  assert.equal(section.status, 403);
  const other = await call(workspace, { method: "PUT", user: operator, body: { collections: { tasks: { upserts: [{ id: "t2", nucleus: "NC-SUL", title: "alterada" }], removed: [] } } } });
  assert.equal(other.status, 403);
  const removal = await call(workspace, { method: "PUT", user: operator, body: { collections: { tasks: { upserts: [], removed: ["t1"] } } } });
  assert.equal(removal.status, 403);
});

test("edições simultâneas de tarefas se somam e a auditoria usa o autor real", { skip }, async () => {
  await call(workspace, { method: "PUT", user: operator, body: { collections: { tasks: { upserts: [{ id: "t1", nucleus: "NC-NORTE", title: "A2" }], removed: [] } } } });
  const second = await call(workspace, { method: "PUT", user: admin, body: { collections: { tasks: { upserts: [{ id: "t3", nucleus: "", title: "C" }], removed: [] } } } });
  assert.deepEqual(second.body.collections.tasks.map((task) => `${task.id}:${task.title}`), ["t1:A2", "t2:B", "t3:C"]);
  const audit = await call(workspace, { method: "PUT", user: operator, body: { collections: { auditEvents: { upserts: [{ id: "e1", actor: "Admin falso", createdAt: new Date().toISOString() }], removed: [] } } } });
  assert.equal(audit.body.collections.auditEvents[0].actor, "Operador Teste");
});

test("gravação a partir de revisão antiga é recusada sem sobrescrever", { skip }, async () => {
  const first = await call(workspace, { method: "PUT", user: admin, body: { sections: { premises: { base: "1", data: encode({ tolerance: "7" }) } } } });
  assert.equal(first.status, 200);
  const stale = await call(workspace, { method: "PUT", user: admin, body: { sections: { premises: { base: "1", data: encode({ tolerance: "8" }) } } } });
  assert.equal(stale.status, 409);
  assert.deepEqual((await core.readSection("premises")).value, { tolerance: "7" });
  const oldClient = await call(workspace, { method: "PUT", user: admin, body: { payload: encode(legacy) } });
  assert.equal(oldClient.status, 409);
});

test("transferências leem o estoque das seções, não da linha antiga", { skip }, async () => {
  const current = await core.readSection("datasets");
  const updated = { estoque: [{ ...current.value.estoque[0], q: 80 }] };
  assert.ok(await core.writeSection("datasets", updated, current.revision));
  const result = await call(transfers, { user: operator, query: { origin: "AAA1" } });
  assert.equal(result.status, 200);
  assert.equal(result.body.options[0].available, 80);
  const foreign = await call(transfers, { user: operator, query: { origin: "BBB1" } });
  assert.equal(foreign.status, 403);
});

test("gravação de versão antiga depois da migração avisa o administrador e não sobrescreve", { skip }, async () => {
  await database.sql`UPDATE agronexus_platform_workspace SET updated_at = NOW() + INTERVAL '1 second' WHERE workspace_key = 'operacional'`;
  const result = await call(workspace, { user: admin });
  assert.ok(result.body.legacyChangedAt);
  assert.deepEqual(decode(result.body.sections.premises), { tolerance: "7" });
  assert.equal((await call(workspace, { user: operator })).body.legacyChangedAt, null);
});

test("importação na tela soma fontes à versão atual, sem conflito com o Power Automate", { skip }, async () => {
  // Uma fonte gravada pelo servidor (como faz o Power Automate) muda a revisão da seção.
  const current = await core.readSection("datasets");
  assert.ok(await core.writeSection("datasets", { ...current.value, mb52: [{ origem: "automatica" }] }, current.revision));
  const importsBefore = await core.readSection("imports");
  assert.ok(await core.writeSection("imports", { ...(importsBefore?.value || {}), mb52: { fileName: "MB52.XLSX", rows: 1 } }, importsBefore?.revision ?? null));

  // A aba aberta antes envia só a fonte que importou, sem revisão: não há conflito.
  const result = await call(workspace, {
    method: "PUT",
    user: admin,
    body: {
      keyed: {
        datasets: { upserts: { cn52: encode([{ origem: "tela" }]) }, removed: [] },
        imports: { upserts: { cn52: encode({ fileName: "CN52.XLSX", rows: 1 }) }, removed: [] },
      },
      collections: { importHistory: { base: null, upserts: [{ id: "h-tela", source: "cn52", importedAt: "2026-12-01T10:00:00.000Z" }], removed: [] } },
    },
  });
  assert.equal(result.status, 200);
  const datasets = (await core.readSection("datasets")).value;
  assert.deepEqual(datasets.mb52, [{ origem: "automatica" }]);
  assert.deepEqual(datasets.cn52, [{ origem: "tela" }]);
  assert.ok(datasets.estoque, "as demais fontes continuam");
  const imports = (await core.readSection("imports")).value;
  assert.equal(imports.mb52.fileName, "MB52.XLSX");
  assert.equal(imports.cn52.fileName, "CN52.XLSX");
  assert.equal(result.body.collections.importHistory[0].id, "h-tela");

  // Operador não grava fontes, e seção que não é por fonte é recusada nesse formato.
  const denied = await call(workspace, { method: "PUT", user: operator, body: { keyed: { datasets: { upserts: { cn52: encode([]) }, removed: [] } } } });
  assert.equal(denied.status, 403);
  const invalid = await call(workspace, { method: "PUT", user: admin, body: { keyed: { premises: { upserts: { a: encode(1) }, removed: [] } } } });
  assert.equal(invalid.status, 400);
});

test("login bloqueia depois de cinco falhas, mesmo com a senha certa", { skip }, async () => {
  await core.createUser({ username: "teste.bloqueio", password, mustChangePassword: false });
  for (let attempt = 0; attempt < 5; attempt += 1) assert.equal((await login("teste.bloqueio", "errada", "10.0.0.2")).status, 401);
  const locked = await login("teste.bloqueio", password, "10.0.0.3");
  assert.equal(locked.status, 429);
  assert.ok(Number(locked.headers["Retry-After"]) > 0);
  assert.equal((await login("nao.existe", "errada", "10.0.0.4")).status, 401);
});

test("trocar a senha encerra as sessões abertas", { skip }, async () => {
  await core.updateUser({ id: operator.id, username: "teste.operador", name: "Operador Teste", role: "viewer", nucleus: "NC-NORTE", password: randomBytes(12).toString("base64url") });
  assert.equal((await call(workspace, { user: operator })).status, 401);
});
