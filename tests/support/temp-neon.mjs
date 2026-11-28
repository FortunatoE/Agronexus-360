// Substitui o driver do Neon nos testes: uma única sessão Postgres com
// search_path = pg_temp. Todas as tabelas são temporárias, as tabelas reais não
// ficam visíveis e tudo desaparece quando a sessão termina.
//
// NUNCA use o endereço com "-pooler". O pooler divide as conexões do servidor com
// outros clientes: a configuração e as tabelas temporárias do teste continuam na
// conexão e podem ser vistas pela aplicação.
import { createRequire, registerHooks } from "node:module";

const require = createRequire(import.meta.url);

export function assertDirectConnection(connectionString) {
  const { hostname } = new URL(connectionString);
  if (hostname.split(".")[0].endsWith("-pooler")) {
    throw new Error("TEST_DATABASE_URL usa o pooler. Use a conexão direta (sem \"-pooler\") de um branch de teste do Neon.");
  }
}

export async function openTemporaryDatabase(connectionString) {
  assertDirectConnection(connectionString);
  const { Pool, neonConfig } = require("@neondatabase/serverless");
  neonConfig.webSocketConstructor = WebSocket;
  const pool = new Pool({ connectionString, max: 1 });
  const client = await pool.connect();
  await client.query("SET search_path TO pg_temp");

  // Uma conexão só: as consultas precisam entrar em fila.
  let queue = Promise.resolve();
  const enqueue = (work) => {
    const result = queue.then(work, work);
    queue = result.catch(() => {});
    return result;
  };
  const sql = (strings, ...values) => {
    const text = strings.reduce((built, part, index) => built + (index ? `$${index}` : "") + part, "");
    return {
      text,
      values,
      then(resolve, reject) {
        return enqueue(async () => (await client.query(text, values)).rows).then(resolve, reject);
      },
    };
  };
  sql.transaction = (queries) => enqueue(async () => {
    await client.query("BEGIN");
    try {
      for (const query of queries) await client.query(query.text, query.values);
      await client.query("COMMIT");
    } catch (error) {
      await client.query("ROLLBACK");
      throw error;
    }
  });
  globalThis.__temporaryNeon = () => sql;

  // A partir daqui, os módulos da API recebem o driver substituto.
  registerHooks({
    resolve(specifier, context, nextResolve) {
      if (specifier === "@neondatabase/serverless") {
        return { url: new URL("./neon-stub.mjs", import.meta.url).href, shortCircuit: true };
      }
      return nextResolve(specifier, context);
    },
  });

  return {
    sql,
    async close() {
      try {
        // Descarta a configuração e as tabelas temporárias antes de devolver a conexão.
        await client.query("DISCARD ALL");
      } finally {
        client.release();
        await pool.end();
      }
    },
  };
}
