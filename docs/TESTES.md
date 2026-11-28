# Testes

```powershell
npm test
```

- `tests/indicators.test.mjs` roda sempre (indicadores, saldo a faturar, campos visíveis ao operador, idade da base,
  endereços das telas e cabeçalhos de segurança).
- `tests/server.test.mjs` só roda com `TEST_DATABASE_URL` definida. Ele usa uma única sessão com
  `search_path = pg_temp`: cria apenas tabelas temporárias, com dados fictícios, e não enxerga as
  tabelas reais.
- **Use somente um branch de teste do Neon, pela conexão direta (host sem `-pooler`). Nunca use o banco
  de produção.** O pooler reaproveita conexões: a configuração e as tabelas temporárias do teste podem
  ficar visíveis para a aplicação. Os testes recusam o endereço do pooler.

# Publicação

1. Publique somente pelo GitHub (branch, pull request, preview, merge). Não use `vercel deploy` a partir
   de uma máquina local: a cópia pode estar atrasada e remover alterações já publicadas.
2. Use em Preview uma `DATABASE_URL` de um branch do Neon, diferente da de produção. Um preview com o
   banco de produção grava na base real.
3. Na primeira leitura após esta versão, a base `operacional` é copiada para linhas `v2:section:*` em uma
   única transação. A linha `operacional` não é alterada. As linhas antigas `section:*` são ignoradas.
4. Voltar para a versão anterior (rollback) faz o site usar de novo a linha `operacional`: o que foi
   editado na versão nova não aparece nela. Se uma versão antiga gravar depois da migração, o
   administrador vê um aviso no topo das telas; nada é sobrescrito automaticamente.
5. Abas abertas com a versão anterior não conseguem salvar e pedem para recarregar.
