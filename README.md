# AgroNexus 360°

<p align="center">
  <img src="docs/assets/agronexus-architecture.svg" alt="Arquitetura operacional do AgroNexus 360" width="100%" />
</p>

<p align="center"><strong>Planejamento agrícola, conciliação SAP, abastecimento e logística operacional em uma única plataforma.</strong></p>

<p align="center">
  <a href="https://agronexus-360.vercel.app">Aplicação em produção</a> ·
  <a href="#novidades--novembro-de-2026">Novidades</a> ·
  <a href="#arquitetura-atual">Arquitetura</a> ·
  <a href="#planejamento-de-safra">Planejamento</a> ·
  <a href="#motor-de-conciliação">Conciliação</a> ·
  <a href="#logística-de-carregamento">Logística</a> ·
  <a href="#fechamentos-comerciais">Fechamentos</a>
</p>

![React](https://img.shields.io/badge/React-19-149eca?logo=react&logoColor=white)
![TypeScript](https://img.shields.io/badge/TypeScript-5-3178c6?logo=typescript&logoColor=white)
![Vite](https://img.shields.io/badge/Vite-8-646cff?logo=vite&logoColor=white)
![Vercel](https://img.shields.io/badge/Deploy-Vercel-000000?logo=vercel&logoColor=white)
![Neon](https://img.shields.io/badge/Base%20central-Neon%20Postgres-00e599)
![SAP](https://img.shields.io/badge/Dados-SAP-0faaff?logo=sap&logoColor=white)

> Projeto pessoal de **Emmanuel Fortunato**, Analista de Planejamento. O AgroNexus 360° transforma regras reais de planejamento, planilhas Excel e relatórios SAP em uma experiência operacional auditável, compartilhada e orientada à decisão.

## Índice

- [Novidades — novembro de 2026](#novidades--novembro-de-2026)
- [Problema que resolve](#problema-que-resolve)
- [Diferenciais profissionais](#diferenciais-profissionais)
- [Capacidades da plataforma](#capacidades-da-plataforma)
- [Arquitetura atual](#arquitetura-atual)
- [Fontes de dados e importação](#fontes-de-dados-e-importação)
- [Planejamento de safra](#planejamento-de-safra)
  - [Planejamento de manejo](#planejamento-de-manejo)
  - [Talhões e variedades](#talhões-e-variedades)
- [Motor de conciliação](#motor-de-conciliação)
- [Visões operacionais](#visões-operacionais)
- [Logística de carregamento](#logística-de-carregamento)
- [Fechamentos comerciais](#fechamentos-comerciais)
- [Segurança, perfis e persistência](#segurança-perfis-e-persistência)
- [Rotinas de e-mail](#rotinas-de-e-mail)
- [Como executar](#como-executar-localmente)
- [Testes](#testes)
- [Operação e publicação](#operação-e-publicação)
- [Roadmap técnico](#roadmap-técnico)

## Novidades — novembro de 2026

### Planejamento de safra (em teste)

- Novo grupo **Planejamento** no menu, com as telas **Talhões e variedades** e **Planejamento de manejo**, liberadas por enquanto só para os usuários de `lib/feature-access.mjs`.
- **Talhões e variedades**: a base de talhões da safra é editada na aplicação, com versões. Talhões divididos (B, C…) aparecem agrupados e abrem no botão (+). As colunas podem ser ocultadas. Os resumos de safrinha filtram por cultura, e a % de SEM. BE conta só as áreas de algodão.
- **Planejamento de manejo**: manejos por família (Herbicida, Fungicida, Inseticida/fert. foliar/adjuvante na mesma tela, Nematicida e TS e sulco), editados na aplicação, com versões e exportação para Excel. A soja tem três manejos: Padrão, Regenerativo e Aphelenchoides.
- **Posicionamento de herbicida talhão a talhão**, no formato da planilha (DAE → etapa → produto), com regras pela cultura e tecnologia da safra anterior, ajustes manuais e copiar e colar entre talhões.
- Filtros por tecnologia, variedade e contexto (filtros avançados), vários manejos de uma vez com Ctrl+clique, modo tela cheia e **histórico de alterações** com o login de quem alterou.

### Automações

- **Importação automática** dos arquivos do SAP via Power Automate (`/api/imports`).
- **Painel de automações** em Configurações: agenda, **Atualizar agora**, pausa geral ou por fonte e histórico.
- **Rotinas de e-mail** das pendências para as unidades.

### Segurança e dados compartilhados

- Permissões de gravação verificadas no servidor. Operadores recebem os volumes dos fechamentos sem as condições comerciais e não recebem CPF nem telefone de motoristas.
- Base central gravada por seção, com número de revisão. Quando duas pessoas alteram a mesma seção, a segunda gravação é recusada com aviso; tarefas e auditoria são somadas item a item.
- Bloqueio temporário após tentativas de login sem sucesso, e encerramento das sessões quando a senha é trocada.
- Botão **Sair**: envia o que está pendente, encerra a sessão, apaga a cópia local do navegador e desconecta as demais abas.
- Alterações pendentes também são enviadas quando a aba é escondida ou fechada.
- Cabeçalhos de segurança na Vercel e SheetJS `0.20.3`.

### Indicadores e regras

- **Execução por grupo de mercadorias** na Visão geral e na Execução, com o peso de cada grupo no volume somado.
- **Dose** exibida somente para um único material e **impacto de volume** somente para um único grupo.
- Grupos que diferem apenas em maiúsculas ou espaços passam a ser um só.
- **Idade da base** em todas as telas: ter dados carregados não significa que estejam atualizados.
- **A faturar** passa a incluir fechamentos sem pedido e a ratear o saldo entre as fazendas do fechamento.

### Interface

- Endereço próprio para cada tela, com o botão voltar do navegador.
- Janelas modais fecham com `Esc`, mantêm o foco e o devolvem ao fechar.
- Cabeçalho fixo nas tabelas de Acompanhamento e Execução.
- Alertas carregados de 30 em 30, com **Criar tarefa** (o formulário é preenchido e a tarefa só é criada ao confirmar).
- Erros de gravação visíveis em todas as telas.
- Correções no menu, no tema escuro e em campos que alargavam a página.

## Problema que resolve

O planejamento de insumos não termina quando a demanda é aprovada. A operação precisa conciliar continuamente plano agrícola, execução, consumo, saldo físico, materiais em trânsito, pedidos pendentes, estoque em armazéns e exceções de cadastro.

Antes do AgroNexus, essa leitura ficava dispersa entre relatórios SAP, Power Query, tabelas dinâmicas, fórmulas e conhecimento tácito. A plataforma organiza essas informações em respostas operacionais claras:

- Quanto do planejamento já foi executado por ciclo, cultura, grupo, subgrupo e núcleo?
- Qual volume ainda precisa ser aplicado e qual é o impacto de uma dose diferente da planejada?
- Há saldo no núcleo, trânsito, armazém ou risco real de ruptura?
- Qual produto precisa de repasse antes da próxima janela de aplicação?
- Qual material não conciliou e exige uma nova premissa ou correção na origem?
- O que foi fechado comercialmente, onde será entregue, quando será faturado e quanto falta vincular ao pedido de compra?
- Qual motorista, veículo, nota fiscal, solicitação e material pertencem à mesma viagem de carregamento?

O objetivo não é apenas exibir indicadores: é deixar explícitas as regras de negócio para que a decisão seja repetível, rastreável e mais rápida.

## Diferenciais profissionais

| Competência | Evidência no projeto |
| --- | --- |
| Conhecimento de negócio | Traduz fluxo de safra, calendário agrícola, abastecimento, faturamento e logística em produto digital. |
| SAP e Excel aplicados | Integra Planejamento, ZPS007, CN52, ZMM_BATCH, MB52, MB5T, pedidos pendentes, solicitações web e pedidos de compra. |
| Engenharia de dados | Normaliza nomes, converte apresentações, aplica fallbacks e mantém exceções como dados auditáveis. |
| Produto operacional | Interface responsiva, filtros, agrupamentos, expansão por detalhe, exportações Excel e ações contextualizadas. |
| Arquitetura full-stack | Frontend React, APIs serverless, autenticação por sessão e base PostgreSQL central gravada em seções compactadas, com controle de revisão. |
| Governança | Perfis administrativos e operadores por núcleo, histórico de tarefas, premissas e trilha de auditoria. |
| Autonomia | Projeto pessoal publicado, versionado e evoluído a partir de situações reais de planejamento. |

## Capacidades da plataforma

| Módulo | Entrega operacional |
| --- | --- |
| Visão geral | Prioridades do dia, riscos, pedidos urgentes, execução por grupo, subgrupo e cultura, DAE por núcleo e idade da base; avisa rotas ativas e direciona à logística. |
| Calendarização | Calendário de aplicações (anual, mensal e semanal) e provisionamento por data ou por DAP, com demanda, saldo, trânsito, armazém e apoio entre núcleos. |
| Acompanhamento | Visão por princípio ativo, material padrão, material físico e localização; totais, estoque convertido/físico e saldo a faturar por ciclo, cultura e núcleo. |
| Execução | Planejado x aplicado e percentual por grupo; dose planejada x utilizada de um material e impacto de volume de um grupo. |
| Importações | Validação de fontes, metadados, data de arquivo, frescor da base e relatório de itens não conciliados. |
| Alertas | Repasse em até 30 dias, risco de disponibilidade, variação expressiva de dose e vencimento de estoque, com atalho para criar tarefa. |
| Tarefas | Farol de pedidos, filtros, histórico de ações, vínculo a pedido/material e exportação. |
| Premissas | Visão tabulada e editável de dimensões, conversões, centros, núcleos, culturas e regras operacionais. |
| Logística | Reservas por saldo de pedido SAP, veículos, motoristas, rota multi-item, status, solicitação WebAgil, NF, agendamento, receitas, sequência de paradas e documentos `.eml`/Excel. |
| Transferências | Solicitação entre fazendas por lote da ZMM_BATCH, etapas fiscal e de receituário, anexos em PDF e exclusão com confirmação. |
| Talhões e variedades | Base de talhões da safra, editável e com versões: sistema, variedade e tecnologia da soja e da safrinha, divisões de talhão, catálogo de variedades, resumos e exportação. |
| Planejamento de manejo | O desenho de manejo por cultura e família, ligado à base de talhões: doses por aplicação, posicionamento de herbicida talhão a talhão, filtros, histórico de alterações e exportação Excel. |
| Fechamentos | Distribuições comercialmente fechadas, por destino ou por fazenda e mês, preço médio hierárquico, forma de pagamento, anotações e vínculo posterior aos pedidos de compra. |
| Usuários | Login, saída, administração de contas e perfis de administrador ou operador por núcleo. |

## Arquitetura atual

```mermaid
flowchart TB
    U[Usuário autenticado] --> WEB[React 19 + TypeScript]
    WEB --> UX[Visões e motor de decisão]
    WEB --> IMPORT[Worker de importação XLSX]
    IMPORT --> RULES[Normalização + Dimensões + Conciliação]
    RULES --> WS[Base operacional em seções com revisão]
    WEB --> API[APIs serverless Vercel]
    API --> AUTH[Autenticação e sessões]
    API --> WS
    AUTH --> DB[(Neon PostgreSQL)]
    WS --> DB
    RULES --> EXPORT[Exportações Excel]
```

### Componentes técnicos

| Camada | Tecnologias | Responsabilidade |
| --- | --- | --- |
| Interface | React 19, TypeScript, Vite/Vinext, Tailwind CSS, Lucide | Navegação, filtros, tabelas, cards, acessibilidade e responsividade. |
| Processamento de planilhas | SheetJS (`xlsx` 0.20.3) + Web Workers | Leitura de Excel e processamento de importações fora da thread principal. |
| Regras de domínio | TypeScript em `lib/` | Conciliação de materiais, indicadores, saldo a faturar, WBS, núcleo, trânsito, conversões e provisionamento. |
| Autenticação | API Vercel + Node `crypto` | Senha com `scrypt` e salt, sessão com token aleatório, cookie `HttpOnly`, `Secure`, `SameSite=Lax` e limite de tentativas. |
| Persistência central | Neon Serverless PostgreSQL | Usuários, sessões, transferências e base operacional compartilhada, com revisão por seção. |
| Transporte da base | JSON compactado em GZIP/Base64, por seção | Só as seções alteradas são enviadas na gravação. |
| Deploy | Vercel | SPA estática e funções serverless para autenticação, usuários, alertas, transferências e base operacional. |

### Estrutura do repositório

```text
Agronexus-360/
├── app/
│   ├── page.tsx                    # Interface, estados, regras de visualização e fluxos
│   ├── globals.css                 # Tokens, tema e responsividade
│   └── layout.tsx                  # Metadados e ícone da aplicação
├── api/
│   ├── _core.js                    # PostgreSQL, usuários, sessões, login e seções da base
│   ├── auth.js                     # Login, sessão atual e saída
│   ├── users.js                    # Administração de usuários
│   ├── workspace.js                # Leitura/gravação da base central com permissões
│   ├── transfers.js                # Transferências entre fazendas
│   ├── imports.js                  # Importação automática, manejos (kind=manejo) e base de talhões (kind=talhoes)
│   ├── _manejo.js                  # Gravação e versões dos manejos
│   ├── _plot-base.js               # Gravação e versões da base de talhões
│   ├── automations.js              # Painel e fila das automações do SAP
│   ├── _automations.js             # Estado, eventos e agenda das automações
│   ├── _automation-schedule.js     # Regras da agenda de extração
│   ├── routines.js                 # Rotinas de e-mail (administração, prévia e teste)
│   ├── cron/routines.js            # Execução diária pelo agendamento da Vercel
│   ├── _routines.js                # Armazenamento, histórico e envio das rotinas
│   ├── _generated/                 # Regras das rotinas compiladas de lib/ (não editar)
│   ├── resolve-map.js              # Resolve links Google Maps para rota utilizável
│   └── send-alert.js               # Integração de alerta por e-mail quando configurada
├── components/                      # Fechamentos, transferências, rotinas de e-mail e dimensões
├── lib/
│   ├── reconciliation.ts           # WBS, núcleo, saldo, trânsito e reconciliação
│   ├── material-dimension.ts       # Material padrão, ativo, grupo, subgrupo e fator
│   ├── operational-normalization.ts # Normalização e leitura tolerante de campos
│   ├── execution-indicators.ts     # Execução por grupo e regras de dose e impacto
│   ├── commercial-allocation.ts    # Saldo a faturar e rateio por fazenda
│   ├── pending-signals.ts          # Pedidos pendentes (tela e rotinas)
│   ├── email-routines.ts           # Montagem dos e-mails das rotinas
│   ├── commercial-closings.ts      # Resolução e visão dos fechamentos
│   ├── plot-base.ts                # Base de talhões e variedades, divisões e resumos
│   ├── manejo-model.ts             # Modelo dos manejos, versões e exportação
│   ├── manejo-coverage.ts          # Quais talhões cada manejo cobre
│   ├── manejo-parse.ts             # Leitura das planilhas de manejo (carga inicial)
│   ├── herbicide-positioning.ts    # Posicionamento de herbicida por talhão
│   ├── planning-log.ts             # Histórico de alterações do planejamento
│   ├── feature-access.mjs          # Usuários liberados para as telas em teste
│   ├── import-parse.ts             # Leitura das fontes (tela e Power Automate)
│   ├── data-freshness.ts           # Idade da base
│   ├── merchandise-group.ts        # Padronização do grupo de mercadorias
│   ├── view-routing.ts             # Endereço de cada tela
│   └── use-dialog-keyboard.ts      # Teclado e foco das janelas modais
├── workers/
│   ├── import-worker.ts            # Parsing de planilhas em segundo plano
│   └── workspace-codec.worker.ts   # GZIP/Base64 da base no navegador
├── tests/                           # Testes de regras e das APIs
├── scripts/                         # Diagnósticos e verificações administrativas
├── public/agronexus-favicon.svg     # Identidade visual do navegador
├── docs/                            # Guia de testes e diagramas deste README
├── vite.vercel.config.ts            # Build voltado para Vercel
└── vercel.json                      # Build, fallback da SPA e cabeçalhos de segurança
```

### Base operacional compartilhada

O dado operacional não depende apenas do navegador local. A base central fica em `agronexus_platform_workspace`, dividida em seções (linhas `v2:section:*`), para que os usuários autorizados trabalhem sobre os mesmos dados:

```text
bundle · datasets · dimensionPremises · imports · importHistory · auditEvents
premises · tasks · logistics · commercialClosings · emailSettings · dashboardSettings
```

- Cada seção tem um número de revisão. A gravação só é aceita quando parte da revisão atual; em caso de conflito, a versão mais recente é carregada e a tela avisa o que precisa ser refeito.
- `tasks` e `auditEvents` são gravadas item a item. A auditoria só recebe eventos novos, com o autor definido pelo servidor.
- Na primeira leitura, a base do formato anterior (linha `operacional`) é copiada para as seções em uma única transação. A linha antiga é preservada e **deixa de ser atualizada**.
- Se uma versão anterior da aplicação gravar na linha antiga depois disso, o administrador vê um aviso. Nada é sobrescrito automaticamente.

O cliente mantém uma cópia sem as planilhas no IndexedDB, como apoio de interface. Ela é apagada quando o usuário sai.

## Fontes de dados e importação

| Fonte | Papel | Exemplos de campos reconhecidos |
| --- | --- | --- |
| Planejamento | Demanda, dose, WBS, área e data prevista | Material, Classificação, Atividade, Talhão, WBS, volume, área e data. |
| ZPS007 | Execução e área registrada | DiagRede, operação, status e área executada. |
| CN52 | Consumo/aplicado | Elemento PEP, centro, talhão, material e quantidade retirada. |
| ZMM_BATCH | Estoque prioritário | Centro, depósito, lote, utilização livre, nome/local de estoque especial. |
| MB52 | Complemento de estoque e valor de carga | Usado somente quando a apresentação não aparece na BATCH; `Val.utiliz.livre` é a fonte prioritária do valor disponível. |
| MB5T | Materiais em trânsito | Centro, destino, material e quantidade. |
| Pedidos pendentes | Demanda em aberto | Pedido, produto, volume e `DtRemPed`. |
| Dimensões.xlsx | Semântica e regras | Ativo, grupo, subgrupo, padrão, conversão, centro, núcleo e cultura. |
| Estoque webAgil | Saldo disponível para carregamento | Produto, lote, saldo, paletes e armazém. |
| Relação de solicitação webAgil | Solicitações de carregamento | Solicitação, destino, produto, lote, quantidade e unidade. |
| Pedidos de compra | Vínculo de fechamentos | Número do pedido, fornecedor, item e quantidade fornecida. |

### Contrato de atualização

1. Um administrador seleciona as fontes na Central de importações.
2. O worker identifica cabeçalhos tolerando variantes de acento, abreviação e pontuação.
3. Os registros são normalizados e conciliados contra as dimensões.
4. As seções alteradas são persistidas na base central e passam a atender os demais usuários.
5. A tela mostra data de arquivo, data de carga e situação de atualização.
6. Itens sem correspondência viram exceções exportáveis; não se tornam saldo ou planejamento artificial.

> Dimensões e Planejamento são bases de referência: não devem receber o aviso de atraso como se fossem fontes de execução diária.

### Importação automática (Power Automate)

Além da tela, os arquivos podem chegar por `POST /api/imports?name=<arquivo>&modified=<data ISO>`, com o conteúdo `.xlsx` no corpo e o cabeçalho `Authorization: Bearer <IMPORT_TOKEN>`. Um fluxo do Power Automate observa a pasta do SharePoint onde a extração do SAP salva os arquivos e envia cada arquivo novo.

- A fonte é reconhecida pelo nome do arquivo (`MB52`, `MB5T`, `CN52`, `ZPS007`, `ZMM_BATCH`, `PEDIDOS PENDENTES`, `PEDIDOS COMPRA`, `PLANEJAMENTO`, `Estoque webAgil`, `Relação de solicitação webAgil`). Outros nomes são ignorados sem erro.
- A leitura usa o mesmo código do worker da tela (`lib/import-parse.ts`), então o resultado é igual ao da importação manual.
- Arquivo idêntico ao último importado é ignorado; planilha vazia ou ilegível é recusada sem alterar a base.
- Cada carga entra no histórico de importações (origem "Power Automate") e na auditoria.
- Limite de 4,4 MB por arquivo (limite de requisição da Vercel).

`IMPORT_TOKEN` é um texto aleatório de pelo menos 24 caracteres, cadastrado em **Production** na Vercel e no fluxo. Sem ele, a rota responde 503.

#### Controle das automações

Em **Configurações → Automação do SAP** (administradores) ficam a agenda da extração, o botão **Atualizar agora**, a pausa geral ou por fonte, a última consulta do Power Automate e o histórico de extrações e arquivos recebidos.

O site não aciona o SAP diretamente: um fluxo de nuvem consulta `POST /api/automations?action=next` a cada 5 minutos (mesmo `IMPORT_TOKEN`). Quando a resposta traz `run: true`, o fluxo roda a extração no computador com SAP e informa o fim em `POST /api/automations?action=finish&runId=…&status=ok|erro`.

- Cada horário da agenda roda uma vez (chave única por dia e horário) e vale por até 1 hora depois da hora marcada.
- Só uma extração por vez; uma extração sem retorno em 2 horas passa a "Sem retorno" e libera a fila.
- Com a automação pausada, nada começa e os arquivos recebidos não alteram a base.
- Tabelas: `agronexus_automation_settings` e `agronexus_automation_events`. Regras da agenda em `api/_automation-schedule.js`.

## Planejamento de safra

O grupo **Planejamento** guarda o **desenho** da safra: o que os coordenadores definem para cada talhão antes de qualquer lançamento no SAP. Ele é separado do planejamento importado (a fonte `PLANEJAMENTO`), que é o lançamento desse desenho no sistema.

```mermaid
flowchart LR
    TV[Talhões e variedades<br/>sistema, variedade, tecnologia,<br/>safra anterior] --> COB[Abrangência<br/>de cada manejo]
    COB --> MAN[Planejamento de manejo<br/>doses por aplicação]
    TV --> POS[Posicionamento de herbicida<br/>talhão a talhão]
    POS --> MAN
    MAN --> XLS[Exportação Excel]
    MAN -. desenho seguido .-> SAP[Lançamento no SAP<br/>fonte PLANEJAMENTO]
```

**Princípios**

- **A base de talhões é a fonte única.** Talhão, área, sistema, variedade e tecnologia vêm de Talhões e variedades. Quem muda a base muda, ao mesmo tempo, a área e o volume de todos os manejos.
- **Editar na aplicação, não reimportar.** As planilhas dos coordenadores foram só a carga inicial. Agora tudo é editado na tela e extraído em Excel quando preciso.
- **Tudo tem versão e autor.** Manejos e base de talhões guardam cada gravação, e qualquer versão pode ser restaurada. O histórico de alterações mostra o que mudou, quem mudou e quando.
- **A regra sugere e o coordenador decide.** No herbicida, a regra escolhe a opção pelo contexto do talhão. O ajuste manual fica marcado (✎) e é preservado.
- **Liberação gradual.** As telas estão em teste na produção, só para os usuários de `lib/feature-access.mjs`. Para liberar a mais pessoas, basta incluir o nome ou login nessa lista.

**Como o coordenador usa**

1. Confere a safra em **Talhões e variedades**: variedade e tecnologia de cada talhão, divisões e cultura da safra anterior.
2. Em **Planejamento de manejo**, filtra pela cultura, tecnologia ou variedade e abre um ou mais manejos (Ctrl+clique).
3. No **herbicida**, revisa o posicionamento talhão a talhão: soqueira e rebrota dependem da cultura anterior (algodão ou milho), o pré também, o pós depende da tecnologia da soja plantada, e a dessecação é padrão.
4. Em **Fungicida**, **Inseticida, fert. foliar e adjuvante**, **Nematicida** (counter) e **TS e sulco**, ajusta produtos, DAE e doses.
5. Exporta para Excel e acompanha as mudanças no **histórico de alterações**.

### Planejamento de manejo

Tela **Planejamento de manejo** (menu Planejamento): o desenho a ser seguido por cultura e grupo. **Não se relaciona com o planejamento importado**: o planejamento do SAP é o lançamento desse desenho.

> **Em teste na produção:** a tela e a rota só respondem aos usuários listados em `lib/feature-access.mjs` (pelo nome exibido ou login); os demais não veem o item no menu e recebem 403 na API.

- **Editado na aplicação.** Administradores liberados criam, duplicam, editam e excluem manejos: produtos, doses por aplicação, aplicações (nome, DAE, unidade por ha ou por 100 kg de semente), talhões e variedades. Cada gravação gera uma versão (com autor e data); qualquer versão anterior pode ser restaurada. Duas pessoas editando o mesmo manejo: a segunda gravação é recusada e pede para recarregar.
- **Filtro por tecnologia e variedade:** mostra só os manejos que cobrem talhões com a tecnologia/variedade escolhida (pela base de talhões, na cultura de cada manejo); o detalhe passa a mostrar área, volume, núcleos e talhões só da seleção, e a grade do herbicida já abre filtrada. Em **Filtros avançados**: núcleo, fazenda, talhão, sistema, manejo da soja, cultura/variedade/tecnologia da safra anterior e produto (manejos que usam). A lista "Ver talhões" de cada manejo tem filtros por núcleo, fazenda, talhão, tecnologia e variedade.
- **Vários manejos de uma vez:** Ctrl+clique (⌘ no Mac) na lista abre mais de um manejo, um abaixo do outro.
- **Histórico de alterações do planejamento:** botão nas telas Planejamento de manejo e Talhões e variedades. Lista, por dia, o que mudou (dose, produto, aplicação/DAE, abrangência, opções e escolhas do posicionamento, campos dos talhões, catálogo), quem alterou (nome e login do usuário; rotinas automáticas aparecem como ajuste automático) e a hora; filtros por origem, pessoa e texto. É montado comparando cada versão salva com a anterior (`lib/planning-log.ts`), então inclui o que foi feito antes dele existir.
- Nas grades de manejo, Total/ha, Nº de aplicações e Volume vêm logo depois do produto (também na exportação); todo manejo tem a opção Expandir (tela cheia).
- **Exportação para Excel:** um manejo, a cultura ou tudo. Cada manejo vira uma aba no formato das planilhas (produtos × aplicações, total/ha, nº de aplicações e volume), mais as abas `Lista` (uma linha por produto × aplicação) e `Talhões`.
- **Abrangência ligada à base de talhões:** cada manejo tem uma regra que escolhe os talhões na tela Talhões e variedades: pelo *manejo da soja* do talhão (Padrão, Regenerativo, Aphelenchoides; um talhão pode ter dois), pela *tecnologia* (TEC2 da soja ou TEC3 da safrinha), pela *variedade* (aceita o nome BJ do catálogo), por *toda a cultura* (na safrinha, pelo sistema do talhão) ou por *lista de talhões*. Talhões, área e volume vêm sempre da base; sem acesso à base, a tela usa os talhões gravados no manejo. Na lista de talhões, um talhão sem letra (AV-18) inclui as divisões criadas depois na base (AV-18B…), salvo se outro manejo da mesma família listar a divisão; talhão que sumiu da base é sinalizado. No posicionamento, talhão novo ou dividido entra pela regra com o próprio contexto. Regras em `lib/manejo-coverage.ts`.
- **Posicionamento de herbicida (soja):** em vez de variantes fixas, cada etapa (toco/destruição de soqueira, rebrota/tiguera, dessecação de plantio, pré-emergente, pós 1–4, dessecação de colheita) tem opções de receita com uma condição sobre o contexto do talhão — cultura da safra anterior (campo "Cultura safra anterior" da base), tecnologia anterior e tecnologia da soja plantada. O talhão recebe a primeira opção que atende; o coordenador pode trocar talhão a talhão (fica marcado como ajuste manual ✎) ou marcar "não aplicar". Visões: talhão a talhão no formato da planilha (talhões nas linhas; nas colunas DAE → etapa → produto; doses nas células), com filtros por contexto e por opção de cada etapa, colunas TL/Soja/TEC2 fixas e modo tela cheia; na edição, DAE no cabeçalho, inclusão (+) e retirada (×) de produtos da etapa e doses digitadas na grade (valem para a opção do talhão), **copiar e colar** a linha, uma etapa ou uma coluna (produto) de um talhão em talhões específicos, em todos de uma variedade/tecnologia (atual ou anterior), cultura anterior, núcleo, fazenda, nos filtrados ou em todos, desmarcando as exceções (colar uma coluna reaproveita ou cria uma opção "ajuste", usada só por escolha manual), regras (ordem, condições, receita, área atendida) e volumes por produto e núcleo; exportação com talhões, doses, regras e volumes. As regras iniciais foram inferidas da planilha HERBICIDA SOJA, e as escolhas que não seguem a regra ficaram como ajustes manuais, preservando o plano. Regras em `lib/herbicide-positioning.ts`.
- **Carga inicial:** os manejos vieram das planilhas dos coordenadores (MANEJO, HERBICIDA, FUNGICIDA, TS e SULCO, COUNTER), lidas por `lib/manejo-parse.ts` (formatos receita, por talhão e por variedade, reconhecidos pelos cabeçalhos). Cada manejo guarda a origem (arquivo e aba). As planilhas não são mais importadas, para não sobrescrever o que foi editado.
- API em `/api/imports?kind=manejo` (GET lista e `&history=<id>`; POST `save` e `delete`), regras em `lib/manejo-model.ts`. Tabelas `agronexus_manejo_designs` e `agronexus_manejo_versions`.

### Talhões e variedades

Tela **Talhões e variedades** (menu Planejamento): a base que orienta o planejamento. Para cada talhão da safra, o sistema (ex.: SOJA + ALGODÃO), a variedade e a tecnologia da soja e da safrinha, STS, sementes por metro, núcleo e variedade BJ, datas de plantio e colheita, população e semente própria; mais o catálogo de variedades (padrão BE e BJ, cultura, tecnologia, sementes por metro ou população, STS e ciclo).

> **Em teste na produção:** liberada só para os usuários de `previewAccess.variedades` em `lib/feature-access.mjs`.

- **Editada na aplicação**, como um documento por safra com versões: cada gravação guarda autor, data, número de talhões e área; qualquer versão pode ser restaurada. Gravação feita sobre versão desatualizada é recusada. Talhão repetido, sem núcleo ou sem área e variedade repetida no catálogo são recusados.
- **Divisões:** talhões com letra no fim são divisões do original (AV-18B é a 2ª divisão de AV-18; BE-13C a 3ª de BE-13). A tabela mostra o talhão com a área somada e os campos comuns ("vários" quando as divisões diferem, por exemplo dividido na safra e não na safrinha); o botão (+) abre as divisões. Colunas podem ser ocultadas (escolha guardada no navegador).
- Nos resumos de safrinha (por variedade e por tecnologia), filtro pela cultura da safrinha (algodão, milho, brachiária…), lida do sistema do talhão.
- No resumo de soja por tecnologia, a opção "Ver % de SEM. BE" mostra a área e o percentual de semente própria (Sim/Não) **somente nas áreas de algodão** (sistema com ALGODÃO), agrupado pela tecnologia do algodão (TEC3, como na planilha de variedades) ou da soja (TEC2), com a participação de cada tecnologia na área de algodão.
- Ao escolher a variedade de um talhão, tecnologia, STS e sementes por metro (ou população, na safrinha) são preenchidos pelo catálogo.
- **Resumos** por variedade e tecnologia (soja e safrinha), sistema e núcleo. **Exportação para Excel** com as abas Talhões (colunas da planilha original), Variedades e os resumos.
- Carga inicial a partir da planilha "GERAL - Base planejamento variedades" (abas PLANEJAMENTO e PREMISSA). Regras em `lib/plot-base.ts`; API em `/api/imports?kind=talhoes`; tabelas `agronexus_plot_bases` e `agronexus_plot_base_versions` (conteúdo comprimido).

## Motor de conciliação

<p align="center">
  <img src="docs/assets/reconciliation-flow.svg" alt="Fluxo de conciliação e governança de dados" width="100%" />
</p>

### Material: semântica antes do código SAP

O código SAP é mantido para auditoria, mas a chave operacional é formada pela descrição normalizada. A hierarquia utilizada é:

```text
Princípio ativo
  └── Material agregado (padrão)
        └── Material físico / apresentação de estoque
```

Exemplo de normalização:

```text
"VÉRTIMEC 84 SC"  → VERTIMEC84SC
"Vertimec-84 SC"  → VERTIMEC84SC
```

Isso reduz falsos negativos por acento, caixa, hífen, espaços ou variações de apresentação. Quando uma relação padrão → físico possui fator, o sistema apresenta estoque convertido e, em detalhe, o saldo físico real.

### WBS, talhão e núcleo

O padrão de WBS é interpretado a partir de:

```text
[Cultura].[Fazenda].[Safra].[Talhão].[Índice da divisão]

A = 1 · B = 2 · C = 3 · D = 4 · E = 5
```

Regras operacionais relevantes:

| Contexto | Regra | Resultado |
| --- | --- | --- |
| Planejamento | Talhão iniciado por `TL` | `NC-TP` |
| Planejamento | Talhão iniciado por `FM` | `NC-STM` |
| Planejamento | Talhão iniciado por `BM` | `NC-BBJ` |
| Planejamento | Núcleo `NC-VER` | `NC-AGV` |
| CN52 | Unidade/talhão com regra BBJ, STM ou TP | Núcleo específico na execução |
| Estoque | Centro `FVR1` | `NC-TP` |
| Estoque | Depósito vazio ou centro `0714` | Armazém central |

Essas regras são contextuais: uma exceção de estoque não reescreve silenciosamente planejamento, execução ou trânsito.

### BATCH, MB52, armazém e lote

| Conceito | Regra |
| --- | --- |
| BATCH | Fonte prioritária: contém lote, saldo e descrição de armazém/cidade. |
| MB52 | Fallback apenas para materiais ausentes na BATCH; evita dupla contagem. |
| Fazenda | Saldo com depósito preenchido, exceto o tratamento específico de armazém. |
| Armazém | Centro `0714` ou depósito vazio; localização usa nome e local do estoque especial quando disponível. |
| Lote | Não fragmenta os visuais decisórios: é consolidado por material, tipo de saldo e localização. |
| Saldo zero | Não é oferecido como apoio de fazenda, armazém ou outro núcleo. |

### Fórmulas que orientam decisão

```text
Demanda da janela       = max(0, planejado − aplicado)
Disponibilidade local   = saldo na fazenda + trânsito
Saldo após atendimento  = disponibilidade local + apoio − demanda
A entregar              = saldo + aplicado + trânsito − quantidade planejada
Impacto de dose         = volume executado − (dose planejada × área executada)
```

O provisionamento aloca saldo central uma única vez por material agregado. Depois disso, sugere apoio de outros núcleos somente para o saldo realmente disponível.

### Governança de exceções

| Exceção | Interpretação | Ação sugerida |
| --- | --- | --- |
| Material sem dimensão | A origem contém uma descrição ainda sem padrão operacional. | Cadastrar novo vínculo ou corrigir a grafia. |
| Núcleo não conciliado | Centro, fazenda ou talhão não possui regra correspondente. | Atualizar a dimensão Centro/Fazenda → Núcleo. |
| Dados incompletos | Campo necessário não veio da fonte. | Corrigir exportação SAP/Excel antes da decisão. |
| Conversão indefinida | Há material físico sem fator para o padrão. | Completar a dimensão de conversão. |

O sistema privilegia ausência explícita de conciliação em vez de transformar incerteza em número zero.

## Visões operacionais

### Visão geral

- Centro de decisão com riscos, pendências e pedidos urgentes.
- Selo de idade da base em todas as telas, calculado pela fonte operacional mais antiga: até 12 horas, atualizada; até 48 horas, em atenção; acima disso, desatualizada.
- Execução por grupo de mercadorias, com o peso de cada grupo, porque grupos de grande volume dominam o percentual geral.
- Execução por subgrupo, separando Safra e Safrinha.
- Área planejada baseada no Planejamento filtrado por `Classificação = Atividade` e `Atividade = PLANTIO SEM ADUBO`, evitando duplicação de hectares.
- DAE por núcleo, cultura e data de plantio, respeitando o ciclo configurado.
- Aviso de rotas em status **Rota ativa**, com atalho direto para Logística.

### Calendarização e provisionamento

- Data inicial e final de avaliação configuráveis.
- Demanda baseada na data prevista do Planejamento.
- Saldo de fazenda, trânsito, pedidos pendentes, armazém e sugestão de apoio entre núcleos.
- Leitura micro por núcleo, material e localização, sem dividir volumes por lote.
- Exportação Excel com visão executiva e detalhada.

### Acompanhamento

- Agrupamento por princípio ativo com total de planejado, estoque, trânsito, aplicado, a entregar e solicitado.
- Filtros por ciclo, grupo, subgrupo, cultura, núcleo e busca textual.
- Expansão progressiva: padrão → material em estoque → localização.
- Identificação de saldo convertido e saldo físico do material quando há fator de conversão.
- Armazém em linha própria com descrição de cidade/localização.
- Coluna **A faturar** com o saldo dos fechamentos, respeitando ciclo, cultura e destino. A mesma regra alimenta o saldo comercial do provisionamento por DAP.

| Situação do fechamento | Saldo a faturar |
| --- | --- |
| Pedido de compra vinculado e localizado | Saldo do fornecedor (`Saldo Forn`), rateado entre os fechamentos do mesmo pedido. |
| Sem pedido localizado, com volume faturado informado | Total fechado − volume faturado. |
| Sem pedido citado e sem volume faturado informado | Volume total fechado. |
| Pedido citado, não localizado e sem volume faturado | Nenhum saldo é presumido. |

Exceção: se o número de pedido citado existe no SAP, mas o material não corresponde, o fechamento fica fora do saldo, para o mesmo documento não ser somado duas vezes. Quando houver entregas por fazenda, o saldo é rateado na proporção do volume de cada uma. Depois que o pedido SAP for emitido, vincule-o ao fechamento para o saldo acompanhar o pedido. A coluna **A entregar** não soma o volume a faturar.

### Execução

- Comparação entre volumes planejados e aplicados.
- Percentual por grupo, subgrupo e ciclo.
- Dose usada ao lado da planejada em cada linha. No resumo, a dose só aparece quando o filtro tem um único material, e o impacto de volume só quando tem um único grupo.
- Segmentação por cultura, ciclo, grupo e subgrupo.

### Alertas e tarefas

- Alertas para produto necessário em até 30 dias sem saldo na fazenda.
- Priorização de repasse a partir de armazém, destacando a localização do saldo.
- Detecção de aumento relevante de dose e itens vencidos.
- Farol de pedidos com base em `DtRemPed`: demanda próxima, possível atraso, atenção e alerta.
- Registro de ações com material/pedido vinculado, histórico paginado e exportação Excel.
- Lista de alertas carregada em partes, com **Criar tarefa** a partir de cada alerta.

## Logística de carregamento

O módulo **Logística** é administrativo e usa as fontes `Estoque webAgil` e `Relação de solicitação webAgil`.

### Configuração rodoviária

- Cadastro de motorista: nome completo, CPF e telefone opcional.
- Cadastro de veículo: placa, modelo, capacidade em quilogramas e paletes, isca/rastreador, tipo interno/terceiro e motorista padrão por placa.
- Cadastro de premissas de rota a partir de uma lista controlada de centros, armazéns e núcleos, com município e link de endereço específico para o mapa.
- Proteção contra excluir motorista ou veículo já vinculado a uma viagem.

### Emissão: uma rota, vários pedidos SAP

Uma viagem não está limitada a um único pedido ou material SAP. O fluxo preserva a separação entre o planejamento de rota e a solicitação operacional do webAgil:

```text
Selecionar pedido SAP com saldo restante
        ↓
Selecionar material físico e saldo consolidado na origem
        ↓
Adicionar item à carga e repetir para os demais pedidos
        ↓
Selecionar data, motorista e veículo
        ↓
Emitir uma viagem única
        ↓
Vincular NF, solicitação webAgil e receitas posteriormente
```

Cada item da rota preserva seu pedido SAP, data solicitada, produto solicitado, produto físico, código, quantidade, origem e destino. O lote não é reservado durante o planejamento: ele é definido no carregamento físico. A viagem concentra a data operacional, motorista, veículo, status, notas fiscais e receitas.

O ciclo configurado da plataforma também orienta a leitura de necessidade. Quando o material do pedido só está planejado em outro ciclo, a tela mantém o pedido disponível, mas mostra o aviso de divergência para que a expedição não seja interpretada com uma demanda incorreta.

### Regras de reserva, capacidade e valor

| Regra | Comportamento operacional |
| --- | --- |
| Saldo de pedido SAP | A quantidade emitida é descontada do saldo disponível do pedido/material. Pedidos totalmente reservados deixam de aparecer na fila para impedir duplicação de volume. Viagens legadas também são reconhecidas por pedido e produto. |
| Estoque da origem | O armazém usa saldo consolidado por material/local; coleta em fazenda usa a unidade com saldo disponível. Materiais sem pedido podem usar o estoque geral. |
| Lote | O lote não é escolhido na reserva inicial; a rota mostra `lote a definir` até a operação física. |
| Peso | Apenas massa explicitamente reconhecida em kg é usada para validar a capacidade. Litros e mililitros não viram kg sem uma densidade cadastrada, evitando conversões incorretas como `2.000 UN × 20 L = 40.000 kg`. |
| Paletes | A carga acumula os paletes informados no estoque webAgil e compara com a capacidade do veículo. |
| Valor da carga | O valor unitário é derivado do estoque SAP, priorizando `MB52[Val.utiliz.livre]`, e é acumulado por item na rota. Cargas acima de R$ 1 milhão sinalizam necessidade de escolta e isca. |
| Mesma placa/data | Ao escolher uma data já usada pela mesma placa, a tela apresenta aviso antes da emissão; o usuário pode confirmar a disponibilidade e seguir. |

### Pós-emissão e rastreabilidade

- Status de operação por viagem: **Em progresso** (fiscal/agendamento), **Rota ativa** (veículo em deslocamento) e **Concluído**.
- A solicitação webAgil é vinculada apenas depois que a rota SAP existe. Uma mesma solicitação pode pertencer a somente uma viagem, e o volume de cada linha é consumido na vinculação para impedir uso infinito de uma solicitação.
- Notas fiscais são vinculadas após a emissão, no bloco fiscal de **destino + responsável (AG)**. A NF só é liberada após selecionar a linha/volume da solicitação WebAgil correspondente; blocos concluídos saem da fila de vínculo e podem ser alterados somente pela edição da viagem.
- O e-mail externo é gerado como arquivo `.eml`, com seleção de todos ou somente dos blocos externos concluídos. O conteúdo só contempla blocos cujo AG difere de Boa Esperança Agropecuária.
- O agendamento é único por viagem, recebe o número de sete dígitos informado pelo usuário e pode reunir várias solicitações.
- O roteiro de grupo possui sequência ajustável de coleta e destinos; a mensagem operacional é reconstruída na mesma ordem escolhida.
- A receita permite várias recomendações por viagem. O seletor único `Fazenda destino · Produto` consome o volume da carga e evita indicar material que não segue para aquela unidade. Cultura e alvo são registrados por recomendação; itens sem receita podem ser marcados e ficam fora do pedido ao agrônomo.
- Ao concluir a etapa de receita, a plataforma prepara um `.eml` com tabela `Fazenda destino | Produto | Volume | Cultura | Alvo` e assunto `CARREGAMENTO <MOTORISTA> - <DATA>`.
- O documento Excel é gerado com **uma linha por item da rota** e inclui data, status, pedido, origem, destino, motorista, placa, NF e dados de receita.
- Operadores não criam ou editam viagens: veem somente viagens em **Rota ativa**, para qualquer unidade, com a tabela operacional `Fazenda destino | Produto | Volume` e sem valores financeiros.

Viagens legadas de uma única solicitação continuam compatíveis com o modelo novo.

## Fechamentos comerciais

O módulo **Fechamentos** também é exclusivo de administradores e cobre a sequência abaixo:

```text
Comercial repassa o fechamento
        ↓
Planejamento distribui por destino e mês
        ↓
Distribuição/calendarização é repassada à operação
        ↓
Pedido de compra é criado e vinculado posteriormente
```

### Distribuições carregadas

As distribuições históricas do arquivo **Resumo fechamentos 26-27** foram carregadas diretamente na base central, sem criar uma nova opção de importação. Cada distribuição conserva fornecedor, vencimento, destino, local de entrega, cultura, princípio ativo, produto, unidade, preço, embalagem, total e volumes mensais.

No cadastro, destino e princípio ativo são oferecidos a partir das premissas vigentes. A forma de pagamento é obrigatória e aceita o detalhamento negociado — por exemplo, barter, caixa ou outra modalidade. Ao vincular um pedido de compra, a lista é filtrada pelo produto conciliado, reduzindo escolhas indevidas.

Os vínculos a pedido permanecem propositalmente vazios até que o administrativo relacione a distribuição ao pedido de compra correspondente. A carga é idempotente: identificadores estáveis impedem duplicação em novas aberturas da aplicação.

Um fechamento também pode ser distribuído por fazenda e mês. Essa divisão é usada no calendário de entregas e no saldo a faturar.

### Perguntas respondidas

- O que já foi fechado para determinado princípio ativo ou produto?
- Qual fornecedor, preço, moeda e vencimento de pagamento?
- Para onde a entrega foi planejada?
- Em qual mês o volume está calendarizado?
- Quanto foi fornecido pelo pedido vinculado e quanto ainda falta fechar?
- Quais observações comerciais, fiscais ou de faturamento acompanham o fechamento?

### Saldo comercial e preço médio

A visão comercial não considera apenas o volume fechado. Para cada chave de planejamento (material, ciclo e destino), ela desconta o que já foi fechado, o estoque alocado e o aplicado, evitando tratar uma cobertura já disponível como necessidade de nova compra.

O detalhamento usa a sequência abaixo, com preço médio ponderado por volume e moeda em cada nível:

```text
Grupo
  └── Subgrupo
        └── Princípio ativo / material planejado
              └── Material fechado
                    └── Fornecedor
```

Assim, a operação visualiza tanto o valor médio agregado da categoria quanto o preço efetivamente negociado por fornecedor e material.

## Segurança, perfis e persistência

### Autenticação

- Senhas não são armazenadas em texto puro: o backend utiliza `scrypt` com salt aleatório.
- O token de sessão é aleatório, armazenado apenas como hash no banco e expira em 12 horas.
- O navegador recebe cookie `HttpOnly`, `Secure`, `SameSite=Lax`.
- Tentativas repetidas sem sucesso bloqueiam temporariamente novos logins, e a resposta não indica se o usuário existe.
- Trocar a senha encerra as sessões abertas daquele usuário.
- **Sair** envia as alterações pendentes antes de encerrar a sessão. Se a gravação falhar, o usuário escolhe entre continuar ou sair sem salvar.
- A Vercel envia cabeçalhos contra incorporação em outros sites e de proteção de conteúdo, definidos em `vercel.json`.
- Não há credenciais operacionais no repositório.

### Perfis

| Perfil | Acesso |
| --- | --- |
| Administrador | Importações, dimensões, configurações, usuários, logística, fechamentos, edição de premissas e gestão completa. |
| Operador | Telas recortadas pelo núcleo definido (o Acompanhamento permanece ampliado) e Logística apenas com rotas ativas. |

O que o **servidor** garante para o operador:

- pode registrar e atualizar tarefas do próprio núcleo, ou sem núcleo, e acrescentar eventos de auditoria; não exclui registros nem grava as demais seções;
- recebe os fechamentos somente com os dados de volume e vínculo, sem preço, moeda, pagamento, fornecedor, local de entrega, embalagem ou anotações;
- não recebe CPF nem telefone de motoristas;
- nas transferências, só solicita a partir do próprio núcleo e vê as que lhe dizem respeito.

O recorte por núcleo das telas é aplicado na interface: as planilhas operacionais chegam a todos os usuários autenticados.

O administrador pode criar, editar e excluir usuários. A aplicação impede remover o próprio usuário logado ou eliminar o último administrador.

### Persistência e desempenho

- Dados operacionais são persistidos na base central e compartilhados entre usuários autorizados.
- Cada seção é compactada antes de ser gravada e descompactada em worker no navegador.
- Somente as seções alteradas são enviadas.
- A tela de carregamento existe para aguardar dados sem bloquear a interface durante parsing, reconciliação e renderização.

## Rotinas de e-mail

Em **Configurações → Rotinas de e-mail**, o administrador cadastra envios automáticos das pendências para as unidades:

| Tipo | Conteúdo | Parâmetro |
| --- | --- | --- |
| Pedidos atrasados | O mesmo e-mail de "Controle de pedidos" de Tarefas, por núcleo. | Atraso mínimo em dias. |
| Materiais em trânsito | Pedidos da MB5T pendentes de aceite, um e-mail por centro de destino. | — |
| Tarefas abertas | Tarefas não concluídas do núcleo, com prazo e responsável. | Vencendo em até N dias (sem prazo também entram). |

- Cada rotina escolhe os dias da semana e as unidades. Os destinatários vêm de **E-mails por núcleo**, e a cópia padrão vai em todos.
- O agendamento da Vercel (`crons` em `vercel.json`) roda **uma vez por dia, às 10:00 UTC (06:00 em Cuiabá)**. No plano gratuito, a execução pode ocorrer em qualquer momento dessa hora.
- Unidade sem pendências não recebe e-mail. Unidade sem destinatário aparece na prévia e no histórico.
- Cada rotina envia no máximo uma vez por dia e unidade, mesmo com **Enviar agora** e o agendamento no mesmo dia.
- Só são aceitos destinatários dos domínios em `EMAIL_ALLOWED_DOMAINS`; os demais são ignorados e registrados.
- A **prévia** mostra os e-mails exatamente como sairiam, sem enviar. O **teste** manda o primeiro e-mail só para o endereço informado.
- Toda execução fica no **histórico de envios**.

### Configuração na Vercel

| Variável | Uso |
| --- | --- |
| `RESEND_API_KEY` | Chave do Resend (já usada pela plataforma). |
| `EMAIL_FROM` | Remetente, por exemplo `AgroNexus <avisos@seudominio.com.br>`. O domínio precisa estar **verificado no Resend**. Sem ela, nada é enviado. |
| `CRON_SECRET` | Texto aleatório longo. A Vercel o envia ao chamar o agendamento; sem ele, o agendamento é recusado. |
| `EMAIL_ALLOWED_DOMAINS` | Domínios aceitos como destinatário, separados por vírgula. Padrão: `agroboaesperanca.com.br`. |
| `EMAIL_REPLY_TO` | Opcional: endereço que recebe as respostas. |
| `ROUTINES_TIMEZONE` | Opcional: fuso usado para "hoje" e o dia da semana. Padrão: `America/Cuiaba`. |

As regras ficam em `lib/email-routines.ts`. As funções em `api/` usam a versão compilada em `api/_generated/`: depois de alterar `lib/`, rode `npm run build:server` e inclua o arquivo gerado no commit. A verificação do GitHub falha se ele estiver desatualizado.

## Como executar localmente

### Pré-requisitos

- Node.js `>= 22.13.0`
- npm
- Uma URL PostgreSQL compatível com Neon Serverless para testar as APIs centrais

### Instalação

```powershell
git clone https://github.com/FortunatoE/Agronexus-360.git
cd Agronexus-360
npm install
```

O pacote `xlsx` é instalado a partir do CDN oficial da SheetJS (`cdn.sheetjs.com`), que precisa estar acessível durante a instalação.

### Variáveis de ambiente

Crie `.env.local` sem incluir dados sensíveis no Git:

```dotenv
DATABASE_URL=postgresql://...
```

`DATABASE_URL` é necessária para login, usuários, transferências e base central. O schema é criado de forma idempotente pela própria camada de API quando a conexão estiver disponível. Para desenvolvimento, use um banco de teste, nunca o de produção.

### Desenvolvimento e validação

```powershell
# desenvolvimento
npm run dev

# validação de lint
npm run lint

# build completo local
npm run build

# artefato SPA usado pela Vercel
npm run build:vercel
```

### Checks auxiliares

Os scripts em `scripts/` existem para diagnósticos administrativos, por exemplo:

```powershell
node scripts/check-db.mjs
```

> **Atenção:** os scripts abaixo foram feitos para o formato anterior, na linha `operacional`, que a aplicação não atualiza mais.
> - `import-commercial-purchases.mjs` está **desativado**: ele grava na linha antiga, e os dados não apareceriam na plataforma.
> - `compact-central-workspace.mjs` não funciona mais.
> - `check-workspace-size.mjs`, `measure-compaction.mjs`, `summarize-workspace.mjs` e `verify-compact-workspace.mts` não refletem a base atual.

Use qualquer script apenas em ambiente autorizado e com `DATABASE_URL` configurada.

## Testes

```powershell
npm test
```

- Os testes de regras (indicadores, saldo a faturar, idade da base, permissões de campos e rotas) rodam sem banco.
- O planejamento tem testes próprios: `plot-base` (base de talhões e divisões), `manejo` (leitura das planilhas, abrangência e exportação), `herbicide-positioning` (regras e ajustes por talhão) e `planning-log` (histórico de alterações). As automações são cobertas por `automations` e `imports`.
- Os testes das APIs só rodam com `TEST_DATABASE_URL` apontando para um **banco de teste**, pela conexão direta, sem pooler. Sem essa variável, são pulados.

A cada pull request e push no `main`, o GitHub Actions roda `npm test` e o build. A verificação sinaliza falhas, mas sozinha não impede o deploy da Vercel; para isso, trabalhe por pull request e exija a verificação aprovada antes do merge.

Veja o guia em [docs/TESTES.md](docs/TESTES.md).

## Operação e publicação

### Vercel

A Vercel publica a produção automaticamente a cada push no `main`. O fluxo recomendado é:

1. Atualizar a cópia local com o `main`.
2. Criar uma branch, validar com `npm test` e `npm run build:vercel`.
3. Abrir um pull request. Antes de usar previews, configure para o ambiente Preview uma `DATABASE_URL` de um banco separado.
4. Fazer o merge no `main` e conferir o deploy.

Evite publicar com `vercel --prod` a partir de uma máquina local: uma cópia atrasada remove alterações já publicadas.

O arquivo `vercel.json` define `npm run build:vercel`, publica `dist-vercel/`, preserva o fallback de SPA e aplica os cabeçalhos de segurança. As APIs em `api/` são detectadas como funções serverless.

Depois de uma publicação, valide o domínio principal e os logs:

```powershell
vercel inspect https://agronexus-360.vercel.app
```

```powershell
vercel logs https://agronexus-360.vercel.app --level error --since 1h
```

> **Rollback:** versões anteriores à base em seções leem a linha `operacional`. Voltar a uma delas não mostra o que foi gravado depois. Planeje antes de voltar de versão.

Abas abertas durante uma atualização podem precisar ser recarregadas.

### Checklist de uma atualização operacional

1. Conferir se as dimensões refletem materiais, centros, núcleos, culturas e fatores atuais.
2. Importar as fontes operacionais atualizadas.
3. Ler o indicador de frescor e o relatório de conciliação.
4. Validar uma amostra material → núcleo → estoque → execução.
5. Rodar calendarização para a janela de interesse.
6. Revisar alertas, tarefas e apoio de armazém/outros núcleos.
7. Registrar ações e compartilhar os documentos necessários com a operação.
8. Na Logística, emitir a rota, vincular solicitações WebAgil e NFs por bloco fiscal, informar o agendamento, revisar o grupo de rota e gerar a solicitação de receitas.

## Roadmap técnico

| Horizonte | Evolução | Valor esperado |
| --- | --- | --- |
| Curto prazo | Liberar o grupo Planejamento para os coordenadores, com perfil próprio de edição. | O desenho da safra deixa de depender das planilhas. |
| Curto prazo | Levar o posicionamento talhão a talhão (hoje no herbicida) para fungicida e inseticida. | A mesma visão por contexto em todos os manejos. |
| Médio prazo | Comparar o desenho de manejo com o planejamento lançado no SAP. | Ver onde o lançamento diverge do que foi desenhado. |
| Curto prazo | Aumentar cobertura de testes do motor de conciliação e contratos de importação. | Mais segurança ao evoluir regras críticas. |
| Curto prazo | Dividir `app/page.tsx` por módulo e levar as regras para `lib/`. | Manutenção mais simples e regras testáveis. |
| Curto prazo | Aplicar também no servidor o recorte das planilhas por núcleo. | Cada perfil recebe somente o necessário. |
| Curto prazo | Versionamento explícito por carga e comparação entre versões. | Auditoria de alterações de saldo, plano e premissas. |
| Médio prazo | Importação processada no servidor, com filas e processamento assíncrono de alertas. | Menor tempo de resposta e maior resiliência. |
| Médio prazo | Integração de e-mail por domínio validado e agenda de notificações. | Alertas rastreáveis sem depender do cliente de e-mail. |
| Médio prazo | Integração mais direta com SAP/webAgil. | Menos manipulação manual de arquivos. |
| Longo prazo | Simulação de cenário de dose, janela, transferência e compra. | Antecipação de risco e decisões de abastecimento mais robustas. |

## Narrativa profissional

> “O AgroNexus 360° nasceu de uma necessidade real do meu trabalho como Analista de Planejamento: transformar relatórios e planilhas operacionais em decisões rápidas, confiáveis e explicáveis. O projeto combina agronegócio, SAP, Excel, modelagem de dados, UX e desenvolvimento full-stack. Mais do que visualizar indicadores, ele organiza regras que antes dependiam de interpretação manual e cria uma base compartilhada para gerir insumos, abastecimento, logística e fechamentos comerciais.”

## Autor

**Emmanuel Fortunato** · Analista de Planejamento · Projeto pessoal de portfólio e inovação operacional.

---

Se este repositório ajudou a enxergar como conhecimento de planejamento pode virar produto digital, uma estrela no GitHub é bem-vinda.
