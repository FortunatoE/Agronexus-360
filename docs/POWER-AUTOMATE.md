# Alimentação automática pelo SharePoint (Power Automate)

Objetivo: os arquivos do SAP e do webAgil ficam numa pasta do SharePoint, e o AgroNexus é atualizado sozinho sempre que um arquivo novo chega nessa pasta, sem passar pela tela de Importações.

```mermaid
flowchart LR
    SAP[SAP / webAgil] -->|extração salva o .xlsx| SP[(Pasta do SharePoint)]
    SP -->|Fluxo 1: arquivo criado ou modificado| PA[Power Automate]
    PA -->|POST /api/imports| AGX[AgroNexus 360]
    AGX -->|lê, valida e grava| DB[(Base central)]
    AGX -. histórico .-> PAINEL[Configurações → Automação do SAP]
```

São dois fluxos independentes:

| Fluxo | O que faz | Obrigatório? |
| --- | --- | --- |
| **1. Importar da pasta** | Envia ao AgroNexus cada arquivo novo ou alterado na pasta do SharePoint. | Sim: é ele que atualiza a plataforma. |
| **2. Extração agendada** | Pergunta ao AgroNexus se é hora de extrair do SAP e roda a extração no computador com SAP, que salva os arquivos na pasta. | Não. Sem ele, alguém extrai do SAP e salva os arquivos na pasta. |

## Antes de começar

1. **Licença:** a ação **HTTP** do Power Automate é *Premium*. Confirme com a TI que sua conta tem Power Automate Premium (ou por usuário/por fluxo). O Fluxo 2 também precisa do Power Automate Desktop no computador com SAP.
2. **Token:** em **Vercel → Settings → Environment Variables**, a variável `IMPORT_TOKEN` (Production) precisa existir, com pelo menos 24 caracteres aleatórios. O mesmo valor vai no fluxo. Em **Configurações → Automação do SAP**, o painel avisa se o token não estiver pronto.
3. **Pasta:** uma pasta do SharePoint só para os arquivos de importação (ex.: `Documentos/AgroNexus/Importação`). Não coloque outras planilhas nela.

## Nomes de arquivo aceitos

A fonte é reconhecida pelo nome do arquivo. Maiúsculas, acentos, `_`, `-` e extensão repetida (`.xlsx.xlsx`) não importam. Uma data ou hora no fim do nome (pelo menos 6 dígitos) também é aceita.

| Fonte | Exemplos aceitos |
| --- | --- |
| Planejamento | `PLANEJAMENTO.xlsx`, `PlanejamentoConsolidado_1796038195648.xlsx` |
| Execução SAP | `ZPS007.xlsx`, `ZPS007_20261201.xlsx` |
| Consumo SAP | `CN52.XLSX` |
| Estoque por lote | `ZMM_BATCH.xlsx` |
| Estoque complementar | `MB52.XLSX`, `MB52 01-12-2026.xlsx` |
| Materiais em trânsito | `MB5T.XLSX` |
| Pedidos pendentes | `PEDIDOS PENDENTES.xlsx` |
| Pedidos de compra | `PEDIDOS COMPRA.xlsx` |
| Estoque webAgil | `Estoque webAgil.xlsx`, `U_31511-T_ConsultaEstoque-D_20261125083906.xlsx` |
| Solicitações webAgil | `Relação de solicitação webAgil.xlsx` |

Outros nomes são **ignorados sem erro**: aparecem no histórico como "ignorado". Cópias como `MB52 (1).xlsx` ou `MB52 copia.xlsx` também são ignoradas. Regras em `lib/import-parse.ts` (`sourceFromFileName`).

## Fluxo 1: importar da pasta do SharePoint

Crie um **fluxo de nuvem automatizado**.

1. **Gatilho:** SharePoint → *Quando um arquivo é criado ou modificado (somente propriedades)*.
   - Endereço do site e Biblioteca: os da pasta de importação.
   - Pasta: a pasta de importação.
2. **Condição:** `Nome do arquivo com extensão` *termina com* `.xlsx` (ou `.XLSX`). Se não, termine o fluxo.
3. **Ação:** SharePoint → *Obter conteúdo do arquivo*, com o *Identificador* do gatilho.
4. **Ação:** HTTP:
   - Método: `POST`
   - URI:
     ```
     https://agronexus-360.vercel.app/api/imports?name=@{encodeUriComponent(triggerOutputs()?['body/{FilenameWithExtension}'])}&modified=@{triggerOutputs()?['body/Modified']}
     ```
   - Cabeçalhos:
     - `Authorization`: `Bearer <IMPORT_TOKEN>`
     - `Content-Type`: `application/octet-stream`
   - Corpo: o *Conteúdo do arquivo* da etapa 3.
   - Em *Configurações* da ação: política de repetição *Exponencial*, 3 tentativas.
5. **(Opcional) Avisar falhas:** depois do HTTP, uma condição em `Código de status` diferente de `200` que envia um e-mail ou mensagem no Teams com o `Corpo` da resposta.

> Guarde o token em uma variável segura do ambiente do Power Automate ou no Azure Key Vault, e não no texto do fluxo, quando a TI permitir.

### Respostas da importação

| Código | Resposta | Significado |
| --- | --- | --- |
| 200 | `imported: true` | Arquivo gravado. Os visuais passam a usá-lo (quem estiver com a página aberta precisa recarregar). |
| 200 | `skipped: true` | Arquivo idêntico ao último importado; nada mudou. |
| 200 | `ignored: true` | Nome não corresponde a nenhuma fonte. |
| 200 | `paused: true` | A automação ou a fonte está pausada no AgroNexus. |
| 400 | `Informe o nome do arquivo` / `Arquivo vazio` | Falta `?name=` com `.xlsx`, ou o corpo veio vazio (verifique a etapa 3). |
| 401 | `Não autorizado` | Token errado ou ausente no cabeçalho `Authorization`. |
| 413 | `Arquivo acima de 4,4 MB` | Limite de requisição da Vercel. Reduza o arquivo (menos colunas ou período). |
| 422 | `Não foi possível ler` / `não tem linhas` | Planilha em formato inesperado ou vazia. A base não foi alterada. |
| 503 | `IMPORT_TOKEN não configurado` | Falta a variável na Vercel. |

Todas as tentativas aparecem em **Configurações → Automação do SAP → histórico**, com o arquivo, a fonte e o resultado.

## Fluxo 2: extração agendada do SAP (opcional)

O AgroNexus guarda a agenda (definida em **Configurações → Automação do SAP**), e o botão **Atualizar agora** pede uma extração fora de hora. O site não acessa o SAP: um fluxo pergunta se há extração a fazer.

1. **Gatilho:** *Recorrência* a cada 5 minutos.
2. **HTTP:** `POST https://agronexus-360.vercel.app/api/automations?action=next`, cabeçalho `Authorization: Bearer <IMPORT_TOKEN>`.
3. **Analisar JSON** da resposta: `{ "run": true|false, "runId": "...", "reason": "..." }`.
4. **Condição** `run` igual a `true`:
   - **Executar um fluxo da área de trabalho** (Power Automate Desktop no computador com SAP) que extrai as transações e salva os `.xlsx` na pasta do SharePoint (pela pasta sincronizada do OneDrive). O Fluxo 1 cuida do envio.
   - **HTTP:** `POST https://agronexus-360.vercel.app/api/automations?action=finish&runId=@{body('Analisar_JSON')?['runId']}&status=ok`. Se o fluxo da área de trabalho falhar, envie `status=erro&detail=<mensagem>`.

Regras: cada horário da agenda roda uma vez; só uma extração por vez; uma extração sem retorno em 2 horas passa a "Sem retorno" e libera a fila. Com a automação pausada, `next` responde `run: false`.

## Testar

1. Coloque um arquivo de teste (ex.: `MB52.XLSX` atual) na pasta.
2. Em até 1 a 2 minutos, o histórico do fluxo no Power Automate deve mostrar o HTTP com código 200.
3. Em **Configurações → Automação do SAP**, o arquivo aparece como "importado". Recarregue a tela de Importações: o cartão da fonte mostra a nova data.

## Problemas comuns

- **Nada aparece no histórico do AgroNexus:** o fluxo não chegou a chamar o site. Veja a execução no Power Automate (gatilho na pasta certa? condição da extensão barrou?).
- **"ignorado":** o nome do arquivo não é reconhecido. Renomeie conforme a tabela acima ou peça para incluir o novo padrão em `lib/import-parse.ts`.
- **"igual":** o arquivo tem o mesmo conteúdo do último importado; a extração pode não ter sido atualizada.
- **"pausado":** retome em **Configurações → Automação do SAP**.
- **Cartão com data antiga depois de "importado":** recarregue a página (F5); a página aberta não se atualiza sozinha.
