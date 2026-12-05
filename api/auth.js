import {
  changeOwnPassword,
  clearPasswordResetRequest,
  clearLoginFailures,
  clearSession,
  clientAddress,
  createSession,
  currentUser,
  findUser,
  loginLockSeconds,
  passwordMatches,
  pendingPasswordResets,
  publicUser,
  recordLoginFailure,
  requestPasswordReset,
  sendError,
} from "./_core.js";

export default async function handler(request, response) {
  try {
    response.setHeader("Cache-Control", "no-store");
    if (request.method === "GET") {
      const user = await currentUser(request, { allowPendingPassword: true });
      // O administrador recebe quantos usuários pediram nova senha, para o aviso na tela.
      const passwordResets = user?.role === "admin" && !user.mustChangePassword ? await pendingPasswordResets() : 0;
      return response.status(200).json({ user, passwordResets });
    }
    if (request.method !== "POST") {
      response.setHeader("Allow", "GET, POST");
      return sendError(response, 405, "Método não permitido.");
    }
    if (request.body?.action === "logout") {
      await clearSession(request, response);
      return response.status(200).json({ ok: true });
    }
    if (request.body?.action === "change-password") {
      try {
        const user = await changeOwnPassword(request, request.body || {});
        return response.status(200).json({ user });
      } catch (error) {
        return sendError(response, error?.status || 500, error instanceof Error ? error.message : "Não foi possível trocar a senha.");
      }
    }
    if (request.body?.action === "forgot-password") {
      const username = String(request.body?.username || "").slice(0, 120);
      const address = clientAddress(request);
      // Usa o mesmo limite de tentativas do login para evitar pedidos em massa.
      if (await loginLockSeconds(`reset:${username}`, address) > 0) return sendError(response, 429, "Muitas tentativas. Tente novamente em alguns minutos.");
      await recordLoginFailure(`reset:${username}`, address);
      await requestPasswordReset(username);
      return response.status(200).json({ ok: true, message: "Pedido enviado. Um administrador vai gerar uma nova senha de acesso para você." });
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
    // Quem lembrou a senha depois de pedir uma nova não precisa mais da ajuda do administrador.
    if (user.reset_requested_at) await clearPasswordResetRequest(user.id);
    await createSession(response, user.id);
    return response.status(200).json({ user: publicUser(user) });
  } catch (error) {
    console.error("Authentication failure", error);
    return sendError(response, 500, "Não foi possível concluir a autenticação.");
  }
}
