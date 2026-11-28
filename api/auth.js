import {
  clearLoginFailures,
  clearSession,
  clientAddress,
  createSession,
  currentUser,
  findUser,
  loginLockSeconds,
  passwordMatches,
  publicUser,
  recordLoginFailure,
  sendError,
} from "./_core.js";

export default async function handler(request, response) {
  try {
    response.setHeader("Cache-Control", "no-store");
    if (request.method === "GET") return response.status(200).json({ user: await currentUser(request) });
    if (request.method !== "POST") {
      response.setHeader("Allow", "GET, POST");
      return sendError(response, 405, "Método não permitido.");
    }
    if (request.body?.action === "logout") {
      await clearSession(request, response);
      return response.status(200).json({ ok: true });
    }
    const username = String(request.body?.username || "");
    const password = String(request.body?.password || "");
    if (!username || !password) return sendError(response, 400, "Informe login e senha.");
    if (username.length > 120 || password.length > 512) return sendError(response, 400, "Login ou senha inválidos.");
    const address = clientAddress(request);
    const lockSeconds = await loginLockSeconds(username, address);
    if (lockSeconds > 0) {
      response.setHeader("Retry-After", String(lockSeconds));
      const minutes = Math.max(1, Math.ceil(lockSeconds / 60));
      return sendError(response, 429, `Muitas tentativas sem sucesso. Tente novamente em ${minutes} minuto(s).`);
    }
    const user = await findUser(username);
    // passwordMatches roda o scrypt mesmo sem usuário, para manter o mesmo tempo de resposta.
    if (!(await passwordMatches(password, user))) {
      await recordLoginFailure(username, address);
      return sendError(response, 401, "Login ou senha inválidos.");
    }
    await clearLoginFailures(username);
    await createSession(response, user.id);
    return response.status(200).json({ user: publicUser(user) });
  } catch (error) {
    console.error("Authentication failure", error);
    return sendError(response, 500, "Não foi possível concluir a autenticação.");
  }
}
