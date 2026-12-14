# AI Incident Atlas

Mapa e linha do tempo de incidentes de segurança envolvendo agentes e modelos de IA, montados
automaticamente a partir de notícias públicas.

O site é estático, sai em **português ou inglês** conforme o idioma do navegador (com um botão para trocar), e mostra **incidentes**, não notícias: as matérias que falam do mesmo ataque ficam
reunidas num incidente, e os desdobramentos (relatórios, projetos de lei, processos) ficam ligados a ele
como **repercussões**. Internamente, incidente e repercussões formam um *caso* (`caso_id`), que também
liga ataques diferentes sobre o mesmo assunto; o site não mostra essa palavra, só "incidentes
relacionados" quando há mais de um. Cada incidente traz a gravidade relatada, o grau de confirmação, a empresa de IA
envolvida, o país da organização atingida e todas as fontes.

O site tem três categorias de visualização, em abas no topo (e com link direto), que juntas somam o
total de **Todos os incidentes**:

- **Ataques de agentes de IA** (`#agentes`) — o próprio agente invadiu, vazou dados ou agiu além do
  permitido, em uso real ou em teste (papéis `agente_em_producao` e `agente_em_teste`).
- **Hackers que usaram IA** (`#hackers`) — pessoas ou grupos usaram IA como ferramenta de ataque
  (papel `ia_como_ferramenta`).
- **Ataques contra IA** (`#contra_ia`) — o alvo foi um sistema de IA, por exemplo injeção de instruções
  ou roubo de modelo (papel `ataque_a_ia`).

Na aba **Todos os incidentes**, a linha do tempo empilha as três categorias.

## Como funciona

1. **Coleta** — feeds de veículos e órgãos de segurança, mais buscas no Google Notícias em inglês e em
   português. Um filtro de palavras, no código, descarta o que não fala de IA antes de gastar qualquer
   chamada de modelo.
2. **Classificação** — cada notícia passa por uma chamada ao [Jev](https://docs.typesafe.ai), modelo da
   TypeSafe AI, com sete perguntas tipadas: se relata um incidente concreto, o papel da IA, a gravidade,
   o grau de confirmação, a empresa, o país e há quanto tempo o incidente ocorreu.
3. **Agrupamento** — o código escolhe candidatos por janela de datas, palavras em comum e empresa; o Jev
   decide, par a par, se é o mesmo incidente e se é o mesmo caso.
4. **Exportação** — `exportar.py` gera `site/dados.json`, que é o contrato com o site.
5. **Publicação** — o site é HTML, CSS e D3, sem framework e sem servidor.

## Estrutura

| Arquivo | Para que serve |
| --- | --- |
| `observatorio.py` | Coleta, classificação, agrupamento e banco SQLite. Roda também pela linha de comando. |
| `painel.py` | Painel de curadoria em Streamlit, de uso local. Não faz parte do site público. |
| `exportar.py` | Gera o `site/dados.json` a partir do banco. |
| `paises.py` | Países para a pergunta de localização e os códigos que o mapa usa. |
| `site/` | O site estático publicado na Vercel. |
| `testar_sem_api.py` | Testa a coleta e o painel com o Jev e as fontes simulados, sem gastar créditos. |
| `site/testar_site.js` | Testa as funções de dados do site, sem navegador. |
| `site/testar_render.js` | Renderiza a página num DOM simulado e simula cliques. Precisa de `npm install jsdom d3 topojson-client` dentro de `site/`. |

## Rodando localmente

```bash
python -m venv .venv
source .venv/bin/activate          # Windows: .venv\Scripts\Activate.ps1
pip install -r requirements.txt

python testar_sem_api.py           # não gasta créditos
python observatorio.py feeds       # confere se as fontes estão no ar

export TYPESAFE_API_KEY=...        # Windows: $env:TYPESAFE_API_KEY='...'
python observatorio.py atualizar   # coleta e classifica
python exportar.py site            # gera site/dados.json

python -m http.server 8080 --directory site
```

O painel de curadoria roda com `python -m streamlit run painel.py --server.port 8505`.

### Refazendo o acervo

Quando as instruções de classificação mudam, o que já está no banco continua com as regras antigas.
Dois comandos corrigem isso, ambos com confirmação e cópia de segurança automática do banco:

```bash
python observatorio.py reagrupar         # refaz incidentes e casos; só paga as comparações
python observatorio.py reclassificar     # passa tudo pelo Jev de novo e reagrupa; uma chamada por notícia
python observatorio.py reclassificar 50  # só as 50 mais recentes
python exportar.py site                  # e então atualiza o site
```

### Corrigindo uma classificação à mão

Quando o Jev erra o papel da IA num incidente, acrescente uma linha a `correcoes.csv` com o link da
notícia (como aparece no site), o papel certo e o motivo. A correção vale para o incidente inteiro e é
aplicada a cada exportação, então sobrevive a reagrupamentos e reclassificações.

Para revisar de uma vez o papel das notícias classificadas como ataque de agente, depois de mudar as
instruções, use `python observatorio.py revisar-papel` (ou a ação **revisar-papel** no *Run workflow*):
uma pergunta por notícia, sem refazer o agrupamento.

Do mesmo jeito, `python observatorio.py revisar-pais` (ou a ação **revisar-pais**) pergunta de novo só o
país da organização atingida, para as notícias dos incidentes que ficaram sem país e fora do mapa.

O `correcoes.csv` também corrige o país: deixe `papel` vazio e preencha `pais` com o código de
`paises.py`, `global` ou `nao_informado` (que tira o incidente do mapa). Para juntar um
incidente repetido a outro, ponha em `juntar_a` o link de uma notícia do incidente que deve ficar.

## Coleta automática

O workflow `.github/workflows/atualizar.yml` roda de hora em hora, coleta, classifica, exporta e faz
commit de `observatorio.db` e `site/dados.json` quando há notícia nova. Rodar com frequência não aumenta
o gasto com o Jev: notícia já vista é descartada antes de qualquer chamada. Ele precisa do segredo `TYPESAFE_API_KEY` em
*Settings → Secrets and variables → Actions*. Dá para rodar na mão em *Actions → Atualizar dados → Run
workflow*, escolhendo quantas notícias novas processar. Nesse mesmo botão, a ação **reagrupar** refaz
incidentes e casos de todo o acervo com as regras atuais (`observatorio.py reagrupar --sim`), cobrando
só as comparações do Jev.

Se você também coletar na sua máquina, rode `git pull` antes, porque o banco é versionado e o robô
escreve nele.

## Publicação na Vercel

Importe o repositório, defina **Root Directory: `site`**, framework **Other** e nenhum comando de build.
Cada push republica o site.

## Limites

A classificação é automática e pode errar. A gravidade reflete o que a notícia relatou, não uma apuração
própria. O país de um incidente só é marcado quando a notícia o informa ou cita uma organização claramente ligada a ele. O repositório guarda apenas
título, link, veículo e data de cada matéria; o texto completo continua no veículo de origem.

Encontrou um erro de classificação ou um incidente que falta?
[Abra uma issue](https://github.com/prof-fabiosantos/ai-incident-atlas/issues/new).
