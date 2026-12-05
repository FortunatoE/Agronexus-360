# AgroNexus 360°

Planejamento agrícola, conciliação SAP, abastecimento e logística operacional em uma única plataforma. Veja o `README.md` e o `PRODUCT.md` para a visão geral.

## Skills do projeto

### O que existe

- **Taste Skill** (`design-taste-frontend`): padrão de design para frontend, contra layouts genéricos "feitos por IA" (tipografia, layout, micro-interações).
- **Caveman** (`caveman` + skills auxiliares como `caveman-commit`, `caveman-review`, `caveman-compress`): respostas curtas que economizam tokens sem perder fatos técnicos.
- **Impeccable** (`impeccable`): auditoria, crítica e polimento de interface (hierarquia, acessibilidade, responsividade, estados vazios, motion).
- **Claude Octopus** (plugin `octo@nyldn-plugins`): revisão e debate com vários modelos para decisões de alto impacto.
- **GStack**: mini equipe de engenharia (planejamento, revisão de diff, QA, ship com PR).

### Onde ficam

**Taste Skill, Caveman e Impeccable** estão em `.claude/skills/` e vêm junto com o repositório. Não é preciso instalar nada: basta clonar o projeto e abrir o Claude Code.

**Octopus e GStack** ficam no nível do usuário, então cada desenvolvedor precisa instalar na própria máquina:

```bash
# Claude Octopus (plugin)
claude plugin marketplace add https://github.com/nyldn/claude-octopus.git
claude plugin install octo@nyldn-plugins
```

```bash
# GStack (requer Bun >= 1.3.3)
git clone --single-branch --depth 1 https://github.com/garrytan/gstack.git ~/.claude/skills/gstack && cd ~/.claude/skills/gstack && ./setup
```

Depois de instalar, reinicie o Claude Code e rode `/octo:setup` para configurar o Octopus.

### Quando usar cada uma

- **GStack**: para planejar (`/office-hours`, `/plan-eng-review`, `/autoplan`), revisar (`/review`), testar (`/qa`) e abrir PR (`/gstack-ship`).
- **Impeccable e Taste Skill**: em qualquer trabalho de interface (telas novas, redesign, polimento, auditoria de UI).
- **Octopus**: em decisões críticas de arquitetura, quando vale ter a opinião de mais de um modelo.
- **Caveman**: em sessões longas, para economizar contexto (`/caveman` para ligar, `stop caveman` para desligar).
