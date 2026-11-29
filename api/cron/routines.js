import { timingSafeEqual } from "node:crypto";
import { routineTimeZone, runScheduledRoutines } from "../_routines.js";
import { localTodayIn } from "../_today.js";

// Chamado pelo agendamento da Vercel (vercel.json → crons). A Vercel envia
// "Authorization: Bearer <CRON_SECRET>" quando a variável CRON_SECRET existe.
function authorized(request) {
  const secret = process.env.CRON_SECRET || "";
  const received = String(request.headers?.authorization || "");
  const expected = `Bearer ${secret}`;
  return Boolean(secret) && received.length === expected.length && timingSafeEqual(Buffer.from(received), Buffer.from(expected));
}

export default async function handler(request, response) {
  response.setHeader("Cache-Control", "no-store");
  if (!process.env.CRON_SECRET) return response.status(503).json({ error: "CRON_SECRET não configurado." });
  if (!authorized(request)) return response.status(401).json({ error: "Não autorizado." });
  try {
    const today = localTodayIn(routineTimeZone);
    const results = await runScheduledRoutines(today);
    console.log("Rotinas de e-mail", today.key, JSON.stringify(results));
    return response.status(200).json({ date: today.key, results });
  } catch (error) {
    console.error("Scheduled email routines", error);
    return response.status(500).json({ error: "Falha ao executar as rotinas." });
  }
}
