import { currentUser, sendError } from "./_core.js";
import { deleteRoutine, emailConfig, listRoutines, listRuns, previewRoutine, routineTimeZone, runRoutine, saveRoutine, scheduleLabel, validateRoutine } from "./_routines.js";
import { localTodayIn } from "./_today.js";

// Rotinas de e-mail: somente administradores.
export default async function handler(request, response) {
  try {
    response.setHeader("Cache-Control", "no-store");
    const user = await currentUser(request);
    if (!user) return sendError(response, 401, "Sessão expirada. Entre novamente.");
    if (user.role !== "admin") return sendError(response, 403, "Apenas administradores podem gerenciar rotinas.");
    const config = emailConfig();
    if (request.method === "GET") {
      return response.status(200).json({
        routines: await listRoutines(),
        runs: await listRuns(),
        config: { ready: config.ready, scheduleReady: config.scheduleReady, from: config.from, domains: config.domains, schedule: scheduleLabel, timeZone: routineTimeZone },
      });
    }
    if (request.method !== "POST") {
      response.setHeader("Allow", "GET, POST");
      return sendError(response, 405, "Método não permitido.");
    }
    const body = request.body || {};
    const today = localTodayIn(routineTimeZone);
    if (body.action === "save") return response.status(200).json({ routine: await saveRoutine(body.routine, user) });
    if (body.action === "delete") {
      await deleteRoutine(body.id);
      return response.status(200).json({ ok: true });
    }
    if (body.action === "preview") return response.status(200).json(await previewRoutine(body.routine, today.date));
    if (body.action === "test" || body.action === "run") {
      const routine = validateRoutine(body.routine);
      if (!routine.id) return sendError(response, 400, "Salve a rotina antes de enviar.");
      const result = await runRoutine(routine, {
        mode: body.action === "test" ? "teste" : "manual",
        today,
        actor: user.name || user.username,
        testRecipient: String(body.testRecipient || "").trim(),
      });
      return response.status(200).json({ result });
    }
    return sendError(response, 400, "Ação inválida.");
  } catch (error) {
    if (error?.status) return sendError(response, error.status, error.message);
    console.error("Email routines", error);
    return sendError(response, 500, "Não foi possível processar as rotinas de e-mail.");
  }
}
