// Regras das rotinas de e-mail, com dados fictícios. Usa o arquivo gerado que
// roda no servidor, para testar exatamente o que vai para a Vercel.
import assert from "node:assert/strict";
import { test } from "node:test";
import { allowedRecipients, planRoutine, routineRunsToday } from "../api/_generated/email-routines.mjs";

const today = new Date(2026, 10, 30);
const order = (reference, center, material, due, quantity = 10) => ({ Pedido: reference, Centro: center, "Descrição Material": material, DtRemPed: due, "Qtd.pendente": quantity, "Qtd. pedido": quantity, "Qtd. entregue": 0 });
const workspace = {
  bundle: { materials: {}, centerToNucleus: { AAA1: "NC-NORTE", BBB1: "NC-SUL" }, cultureToCycle: {}, conversions: {} },
  dimensionPremises: [],
  premises: { excludedStatus: "EXCL" },
  datasets: {
    planejamento: [],
    execucao: [],
    pedidosCompra: [],
    pedidos: [
      order("4500000001", "AAA1", "PRODUTO A", "20/11/2026"),
      order("4500000002", "AAA1", "PRODUTO B", "28/11/2026"),
      order("4500000003", "BBB1", "PRODUTO C", "01/11/2026"),
    ],
    transito: [
      { "Centro receptor": "AAA1", Pedido: "4500000009", "Centro fornecedor": "0714", "Texto breve material": "PRODUTO D", "Qtd.trânsito": 5, UMB: "L" },
    ],
  },
  tasks: [
    { id: "t1", title: "Vencida", nucleus: "NC-NORTE", dueDate: "2026-11-25", status: "Aberta" },
    { id: "t2", title: "Longe", nucleus: "NC-NORTE", dueDate: "2026-12-30", status: "Aberta" },
    { id: "t3", title: "Feita", nucleus: "NC-NORTE", dueDate: "2026-11-01", status: "Concluída" },
    { id: "t4", title: "Sem prazo", nucleus: "NC-SUL", status: "Em andamento" },
  ],
  emailSettings: { defaultCopy: "copia@empresa.com.br", nucleusRecipients: { "NC-NORTE": "norte@empresa.com.br; outro@externo.com" } },
};
const routine = (kind, extra = {}) => ({ id: "r", name: "R", kind, active: true, weekdays: [1], minimumDays: 5, nuclei: [], ...extra });

test("pedidos: só entram os atrasados além do mínimo, separados por unidade", () => {
  const plan = planRoutine(routine("pedidos"), workspace, today);
  assert.deepEqual(plan.messages.map((m) => [m.unit, m.count]), [["NC-NORTE", 1]]);
  assert.match(plan.messages[0].html, /4500000001/);
  assert.doesNotMatch(plan.messages[0].html, /4500000002/);
  assert.deepEqual(plan.messages[0].to, ["norte@empresa.com.br", "outro@externo.com"]);
  assert.deepEqual(plan.messages[0].cc, ["copia@empresa.com.br"]);
  // NC-SUL tem atraso, mas não tem destinatário.
  assert.deepEqual(plan.missingRecipients, [{ unit: "NC-SUL", count: 1 }]);
});

test("pedidos: atraso mínimo menor inclui mais pedidos", () => {
  const plan = planRoutine(routine("pedidos", { minimumDays: 1 }), workspace, today);
  assert.equal(plan.messages[0].count, 2);
});

test("unidades selecionadas limitam o envio", () => {
  const plan = planRoutine(routine("pedidos", { nuclei: ["NC-SUL"] }), workspace, today);
  assert.equal(plan.messages.length, 0);
  assert.deepEqual(plan.missingRecipients.map((m) => m.unit), ["NC-SUL"]);
});

test("trânsito: o e-mail sai por centro, para o destinatário do núcleo", () => {
  const plan = planRoutine(routine("transito"), workspace, today);
  assert.deepEqual(plan.messages.map((m) => [m.unit, m.count]), [["AAA1", 1]]);
  assert.deepEqual(plan.messages[0].to.slice(0, 1), ["norte@empresa.com.br"]);
});

test("tarefas: abertas vencidas ou dentro do horizonte, nunca as concluídas", () => {
  const plan = planRoutine(routine("tarefas", { minimumDays: 3 }), workspace, today);
  assert.equal(plan.messages.length, 1);
  assert.match(plan.messages[0].html, /Vencida/);
  assert.doesNotMatch(plan.messages[0].html, /Longe|Feita/);
  assert.deepEqual(plan.missingRecipients, [{ unit: "NC-SUL", count: 1 }]);
});

test("destinatários fora dos domínios permitidos são barrados", () => {
  assert.deepEqual(allowedRecipients(["a@empresa.com.br", "b@externo.com", "C@EMPRESA.COM.BR"], ["empresa.com.br"]), {
    accepted: ["a@empresa.com.br", "C@EMPRESA.COM.BR"],
    rejected: ["b@externo.com"],
  });
});

test("rotina só roda ativa e nos dias escolhidos", () => {
  assert.equal(routineRunsToday(routine("pedidos"), 1), true);
  assert.equal(routineRunsToday(routine("pedidos"), 2), false);
  assert.equal(routineRunsToday(routine("pedidos", { active: false }), 1), false);
});
