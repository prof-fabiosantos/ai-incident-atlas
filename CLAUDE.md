# CLAUDE.md

This file provides guidance to Claude Code (claude.ai/code) when working with code in this repository.

O projeto, o código, os comentários e as mensagens de commit são em português. O site publicado é
bilíngue (pt/en).

## Comandos

```bash
pip install -r requirements.txt            # coleta: requests, feedparser, pandas; painel: streamlit, plotly

python testar_sem_api.py                   # testes da coleta/agrupamento com Jev, Google Notícias e GDELT simulados
node site/testar_site.js                   # funções de dados do site, sem dependências
node site/testar_render.js                 # renderiza a página em DOM simulado e simula cliques
                                           # (precisa de `npm install jsdom d3 topojson-client` dentro de site/)

python observatorio.py feeds               # confere os feeds, sem custo
python exportar.py site                    # banco -> site/dados.json (aplica correcoes.csv)
python -m http.server 8080 --directory site
python -m streamlit run painel.py --server.port 8505   # painel local de curadoria (só leitura)
```

Os testes são scripts com uma lista de verificações em sequência; não há como rodar uma verificação
isolada, e cada script termina com "N de M verificações passaram". `testar_sem_api.py` usa um banco
temporário (variável `OBSERVATORIO_DB`) e nunca toca o `observatorio.db`; a seção do painel falha se o
`plotly` não estiver instalado, sem relação com o resto. No Windows, scripts que imprimem títulos de
notícias precisam de `PYTHONIOENCODING=utf-8`.

### Operações que custam dinheiro

Toda chamada ao Jev (API da TypeSafe AI) é cobrada. A chave `TYPESAFE_API_KEY` existe só como segredo
do GitHub Actions, não na máquina local, por isso as operações pagas rodam pelo workflow:

```bash
gh workflow run atualizar.yml -R prof-fabiosantos/ai-incident-atlas -f acao=coletar -f maximo=100
gh workflow run atualizar.yml -R prof-fabiosantos/ai-incident-atlas -f acao=reagrupar      # ~2.000 chamadas
gh workflow run atualizar.yml -R prof-fabiosantos/ai-incident-atlas -f acao=revisar-papel  # 1 pergunta por notícia de agente
gh workflow run atualizar.yml -R prof-fabiosantos/ai-incident-atlas -f acao=revisar-pais   # 1 pergunta por notícia de incidente sem país
```

Na linha de comando, `reagrupar`, `reclassificar`, `revisar-papel` e `revisar-pais` pedem confirmação; `--sim` a pula
(é o que o workflow usa) e, em `reagrupar`, imprime no log a nota de cada comparação. Confirme o custo
com a pessoa antes de disparar reagrupamento, reclassificação ou revisão.

## Arquitetura

Pipeline em `observatorio.py`, de uma notícia até o site:

1. **Coleta**: Google Notícias (`CONSULTAS_NOTICIAS`, uma busca por idioma e tema) e feeds de segurança
   (`FEEDS`). `PADRAO_IA` descarta, no código, o que não fala de IA antes de qualquer chamada paga.
   Notícia já vista (mesmo `id`, que é o hash da URL canônica, ou mesmo título normalizado) é descartada
   antes do Jev, então rodar a coleta com mais frequência não aumenta o custo.
2. **Classificação**: uma chamada ao Jev por notícia com as perguntas tipadas de `PERGUNTAS_NOTICIA`
   (`e_incidente`, `papel`, `gravidade`, `confirmacao`, `empresa`, `pais`, `defasagem`). As opções de
   cada pergunta são os dicionários `PAPEIS`, `CONFIRMACOES`, `EMPRESAS` etc.; o texto delas *é* o
   prompt, então mudar uma definição muda a classificação das notícias novas, mas não das antigas.
3. **Agrupamento** (`agrupar`): `candidatos` escolhe no código até `MAX_CANDIDATOS` notícias anteriores
   (janela de datas + palavras em comum + mesma empresa) e o Jev responde `PERGUNTAS_PAR` para cada par.
   `mesmo_incidente >= LIMIAR_MESMO` junta ao incidente; senão `mesmo_caso >= LIMIAR_CASO` junta ao caso.
4. **Agregação** (`tabela_incidentes`): uma linha por incidente. O título e a gravidade vêm de uma notícia
   "representante" (relata o ataque, melhor confirmação, maior `e_incidente`); o papel é o da maioria das
   fontes (`papel_do_incidente`).
5. **Exportação** (`exportar.py`): aplica `correcoes.csv` e grava `site/dados.json`, que é o contrato com
   o site. O JSON guarda só título, link, veículo e data de cada matéria, nunca o texto.

### Modelo de dados

Tabela única `noticias` no SQLite (`observatorio.db`, versionado no git). Dois níveis de agrupamento:

- `incidente_id`: um ataque concreto (mesma invasão, mesmas vítimas); várias notícias, um incidente.
- `caso_id`: o assunto inteiro, com um ou mais incidentes relacionados e as **repercussões** (notícias
  com `caso_id` e sem `incidente_id`: leis, processos, investigações, relatórios).

`e_incidente()` exige `papel` fora de `desdobramento`/`sem_incidente`: um desdobramento nunca vira fonte
de incidente, mesmo que o Jev diga que ele "relata um incidente". O site não mostra a palavra "caso" (o
`testar_render.js` verifica): mostra incidentes, suas repercussões e "N incidentes relacionados" quando
um caso tem mais de um incidente.

### Curadoria

`correcoes.csv` (url, papel, observacao, pais, juntar_a) corrige à mão o papel da IA e o país (campo vazio não muda nada) e junta incidentes repetidos (`juntar_a` é o link de uma notícia do incidente de destino). Cada linha vale para o incidente
inteiro a que a notícia pertence no momento da exportação, então sobrevive a reagrupamentos. Papel
ou país inválido levanta erro.

### Site (`site/`)

HTML, CSS e D3 sem framework nem build; a Vercel publica `site/` como raiz a cada push na `main`.
`app.js` é um arquivo só: as funções de dados (`aplicarFiltros`, `porSemana`, `ordenarIncidentes`…) ficam
separadas do desenho e são exportadas por `module.exports` para os testes em Node.

- `TEXTOS.pt` e `TEXTOS.en` precisam ter exatamente as mesmas chaves, inclusive nos grupos aninhados
  (`papeis`, `vistas`, `categorias`…); o `testar_site.js` falha se divergirem.
- `CATEGORIAS` mapeia o `papel` para as abas: agentes (`agente_em_teste`, `agente_em_producao`), hackers
  (`ia_como_ferramenta`) e contra IA (`ataque_a_ia`). As três somam o total de "Todos"; os testes
  verificam a soma. Cada aba tem link direto (`#agentes`, `#hackers`, `#contra_ia`).
- A lista abre ordenada por "mais recentes" (data da última notícia de cada incidente).

## Fluxo de trabalho no repositório

- O GitHub Actions (`.github/workflows/atualizar.yml`) coleta de hora em hora e faz commit de
  `observatorio.db` e `site/dados.json` na `main` quando há notícia nova. Sempre `git pull --rebase` antes
  de commitar ou de mexer no banco localmente; como o banco é binário, conflitos nele não se resolvem por
  merge: restaure a versão de um commit (`git checkout <sha> -- observatorio.db site/dados.json`).
- Todo push na `main` vai direto para produção (`ai-incident-atlas.com.br`).
- Antes de pagar por um reagrupamento depois de mexer em `candidatos`, simule a escolha de candidatos
  numa cópia em memória do banco (sem chamar o Jev) e confira casos conhecidos. O acervo é quase todo em
  inglês e o resumo das notícias do Google Notícias repete o título e o nome do veículo; um filtro por
  raridade de palavras (IDF) já foi revertido porque separava por idioma o mesmo ataque (o da Austrália).
