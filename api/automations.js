// Automação do SAP.
// - Power Automate (Authorization: Bearer IMPORT_TOKEN):
//     POST /api/automations?action=next              → { run, runId?, reason? }
//     POST /api/automations?action=finish&runId=&status=ok|erro&detail=
// - Administradores (sessão): GET para o painel; POST { action: save | run | cancel }.
import { currentUser, readSection, sendError } from "./_core.js";
import { automationTimeZone, localClock, nextSlot } from "./_automation-schedule.js";
import { cancelRun, claimNext, finishRun, listEvents, readSettings, requestRun, saveSettings, tokenAuthorized } from "./_automations.js";

async function flowAction(action, url, response) {
  if (action === "next") return response.status(200).json(await claimNext());
  const runId = url.searchParams.get("runId") || "";
  const ok = String(url.searchParams.get("status") || "").toLowerCase() === "ok";
  const status = await finishRun(runId, ok, url.searchParams.get("detail") || "");
  return response.status(200).json({ ok: true, status });
}

export default async function handler(request, response) {
  response.setHeader("Cache-Control", "no-store");
  try {
    const url = new URL(request.url || "/", "http://localhost");
    const flow = url.searchParams.get("action");
    if (flow === "next" || flow === "finish") {
      if (request.method !== "POST") return sendError(response, 405, "Use POST.");
      if (!process.env.IMPORT_TOKEN) return sendError(response, 503, "IMPORT_TOKEN não configurado.");
      if (!tokenAuthorized(request)) return sendError(response, 401, "Não autorizado.");
      return await flowAction(flow, url, response);
    }

    const user = await currentUser(request);
    if (!user) return sendError(response, 401, "Sessão expirada. Entre novamente.");
    if (user.role !== "admin") return sendError(response, 403, "Apenas administradores podem gerenciar as automações.");
    const actor = user.name || user.username;

    if (request.method === "GET") {
      const [settings, events, imports] = await Promise.all([readSettings(), listEvents(), readSection("imports")]);
      return response.status(200).json({
        settings,
        events,
        imports: imports?.value || {},
        config: {
          tokenReady: Boolean(process.env.IMPORT_TOKEN && process.env.IMPORT_TOKEN.length >= 24),
          timeZone: automationTimeZone,
          nextSlot: nextSlot(settings, localClock(automationTimeZone)),
        },
      });
    }
    if (request.method !== "POST") {
      response.setHeader("Allow", "GET, POST");
      return sendError(response, 405, "Método não permitido.");
    }
    const body = request.body || {};
    if (body.action === "save") return response.status(200).json({ settings: await saveSettings(body.settings, actor) });
    if (body.action === "run") return response.status(200).json({ id: await requestRun(actor) });
    if (body.action === "cancel") {
      await cancelRun(body.id, actor);
      return response.status(200).json({ ok: true });
    }
    return sendError(response, 400, "Ação inválida.");
  } catch (error) {
    if (error?.status) return sendError(response, error.status, error.message);
    console.error("Automations", error);
    return sendError(response, 500, "Não foi possível processar as automações.");
  }
}
