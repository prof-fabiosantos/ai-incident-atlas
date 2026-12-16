/* Renderiza o site num DOM simulado e confere o resultado, sem navegador.

   Precisa de dependências de desenvolvimento, instaladas só nesta pasta:
       npm install jsdom d3 topojson-client
   Depois:
       node testar_render.js

   O testar_site.js roda sem nada instalado e cobre as funções de dados.
   Este aqui vai além: executa o app.js inteiro, desenha o mapa e simula cliques.
*/
const fs = require('fs');
const path = require('path');
const { JSDOM } = require('jsdom');
const d3 = require('d3');
const topojson = require('topojson-client');

const SITE = __dirname;
const espera = (ms) => new Promise((r) => setTimeout(r, ms));
const res = [];
const ok = (c, m) => { console.log((c ? '  OK     ' : '  FALHOU ') + m); res.push(!!c); };

// Topologia mínima com dois países: 76 (Brasil) e 724 (Espanha).
const MUNDO = {
  type: 'Topology', arcs: [[[0, 0], [100, 0], [0, 100], [-100, 0], [0, -100]]],
  transform: { scale: [0.01, 0.01], translate: [-50, -20] },
  objects: { countries: { type: 'GeometryCollection', geometries: [
    { type: 'Polygon', id: '76', arcs: [[0]] },
    { type: 'Polygon', id: '724', arcs: [[0]] },
  ] } },
};

function montar(dados, lingua) {
  const html = fs.readFileSync(path.join(SITE, 'index.html'), 'utf8')
    .replace(/<script[^>]*><\/script>/g, '');            // os scripts entram pelo require
  const dom = new JSDOM(html, { pretendToBeVisual: true, url: 'https://exemplo.test/' });  // precisa de origem para ter localStorage
  Object.defineProperty(dom.window.navigator, 'language', { value: lingua || 'pt-BR', configurable: true });
  try { dom.window.localStorage.clear(); } catch (e) { /* sem storage */ }
  const erros = [];
  global.window = dom.window;
  global.document = dom.window.document;
  const d3mock = { ...d3 };                              // o namespace do d3 v7 é congelado
  d3mock.json = (url) => Promise.resolve(url.includes('dados.json') ? dados : MUNDO);
  global.d3 = d3mock;
  global.topojson = topojson;
  dom.window.console = { error: (...a) => erros.push(a.join(' ')), log: () => {} };
  delete require.cache[require.resolve(path.join(SITE, 'app.js'))];
  const estilo = dom.window.document.createElement('style');   // para conferir o que fica escondido de fato
  estilo.textContent = fs.readFileSync(path.join(SITE, 'styles.css'), 'utf8');
  dom.window.document.head.appendChild(estilo);
  require(path.join(SITE, 'app.js'));
  return { dom, doc: dom.window.document, erros };
}

const clique = (dom, elemento) => elemento.dispatchEvent(new dom.window.MouseEvent('click', { bubbles: true }));

(async () => {
  const original = JSON.parse(fs.readFileSync(path.join(SITE, 'dados.json'), 'utf8'));
  const copia = () => JSON.parse(JSON.stringify(original));

  console.log('1. Página completa');
  let { doc, erros } = montar(original);
  await espera(400);
  ok(!erros.length, `nenhum erro no console (${erros.join(' | ') || 'nenhum'})`);
  ok(!doc.querySelector('.cartao') && !doc.getElementById('cartoes'), 'sem cartões de totais');
  ok(doc.getElementById('total-noticias').textContent.includes('notícias analisadas'),
     `notícias analisadas na linha de atualização (${doc.getElementById('total-noticias').textContent})`);
  ok(doc.getElementById('titulo-incidentes').textContent === `Incidentes (${original.incidentes.length})`,
     `título da lista com a contagem (${doc.getElementById('titulo-incidentes').textContent})`);
  ok(doc.querySelectorAll('.incidente').length === original.incidentes.length,
     `um bloco por incidente (${doc.querySelectorAll('.incidente').length})`);
  ok(doc.querySelectorAll('#tempo rect.barra').length > 0, 'linha do tempo desenhada');
  const app = require(path.join(SITE, 'app.js'));
  const grupoPais = doc.getElementById('grupo-pais');
  ok(grupoPais.hidden && doc.defaultView.getComputedStyle(grupoPais).display === 'none',
     'sem país escolhido, o filtro de país não aparece');
  const semanas = app.porSemana(original.incidentes, original.gerado_em);
  const rotulos = [...doc.querySelectorAll('#tempo .eixo')][0].querySelectorAll('.tick');
  ok(rotulos[rotulos.length - 1].__data__ === semanas[semanas.length - 1].semana
     && semanas[semanas.length - 1].semana >= app.inicioDaSemana(original.gerado_em.slice(0, 10)),
     `a semana da última coleta está no eixo, com data (${rotulos[rotulos.length - 1].__data__})`);
  ok(doc.getElementById('gerado').textContent !== 'carregando…', 'data da última atualização preenchida');
  const interface_ = doc.body.cloneNode(true);       // os títulos das matérias podem dizer "caso"
  interface_.querySelectorAll('.titulo-incidente, .fontes').forEach((el) => el.remove());
  ok(!/\bcasos?\b/i.test(interface_.textContent), 'a palavra "caso" não aparece nos textos do site');
  const comRelacionados = doc.querySelectorAll('.caso-titulo').length;
  const gruposMultiplos = new Set(original.incidentes.map((i) => i.caso).filter((c, _, todos) =>
    todos.indexOf(c) !== todos.lastIndexOf(c))).size;
  ok(comRelacionados === gruposMultiplos, `"incidentes relacionados" só onde há mais de um (${comRelacionados})`);

  console.log('2. Mapa com países');
  const comPais = copia();
  comPais.incidentes.forEach((i, n) => Object.assign(i, n % 2
    ? { pais: 'bra', numerico: '076', pais_nome: 'Brasil' }
    : { pais: 'esp', numerico: '724', pais_nome: 'Espanha' }));
  let montado = montar(comPais);
  await espera(400);
  doc = montado.doc;
  ok(doc.querySelectorAll('#mapa path.com-dado').length === 2, 'dois países pintados');
  ok(!doc.getElementById('mapa-caixa').hidden, 'mapa visível');
  const total = comPais.incidentes.length;
  ok(doc.getElementById('conta-mapa').textContent.startsWith(`${total} de ${total} `),
     `quantos incidentes estão no mapa (${doc.getElementById('conta-mapa').textContent})`);

  console.log('3. Clique no país filtra e limpa');
  const antes = doc.querySelectorAll('.incidente').length;
  clique(montado.dom, doc.querySelector('#mapa path.com-dado'));
  await espera(150);
  const depois = doc.querySelectorAll('.incidente').length;
  ok(depois < antes, `a lista encolheu ao clicar no país (${antes} para ${depois})`);
  ok(!doc.getElementById('grupo-pais').hidden && doc.getElementById('limpar-pais').textContent.trim()
     && doc.defaultView.getComputedStyle(doc.getElementById('grupo-pais')).display !== 'none',
     'apareceu o botão de limpar o país, com o nome dele');
  clique(montado.dom, doc.getElementById('limpar-pais'));
  await espera(150);
  ok(doc.querySelectorAll('.incidente').length === antes, 'limpar o país traz a lista de volta');

  console.log('4. Sem país informado, o mapa some');
  const semPais = copia();
  semPais.incidentes.forEach((i) => Object.assign(i,
    { pais: 'nao_informado', numerico: null, pais_nome: 'País não informado' }));
  montado = montar(semPais);
  await espera(400);
  doc = montado.doc;
  ok(doc.getElementById('mapa-caixa').hidden, 'mapa escondido em vez de vazio');
  ok(doc.getElementById('conta-mapa').hidden, 'sem mapa, sem a contagem do mapa');
  ok(doc.getElementById('nota-mapa').textContent.includes('Nenhuma das notícias'),
     'explicação no lugar do mapa');

  console.log('5. Idiomas');
  montado = montar(original, 'en-US');
  await espera(400);
  doc = montado.doc;
  ok(doc.documentElement.lang === 'en', 'navegador em inglês abre o site em inglês');
  ok(doc.getElementById('titulo-incidentes').textContent.startsWith('Incidents'),
     `título da lista em inglês (${doc.getElementById('titulo-incidentes').textContent})`);
  ok(doc.getElementById('total-noticias').textContent.includes('articles analysed'), 'contagem de notícias em inglês');
  ok(doc.querySelector('[data-i18n="mapa_titulo"]').textContent.includes('affected'), 'títulos em inglês');
  const botaoPt = [...doc.querySelectorAll('#idiomas .chip')].find((b) => b.textContent === 'PT');
  clique(montado.dom, botaoPt);
  await espera(200);
  ok(doc.documentElement.lang === 'pt-BR', 'clicar em PT troca o idioma da página');
  ok(doc.getElementById('titulo-incidentes').textContent.startsWith('Incidentes'), 'título volta ao português');
  ok(doc.querySelector('#filtro-papel .chip').textContent.includes('Agente'), 'filtros traduzidos');
  let salvo = null;
  try { salvo = montado.dom.window.localStorage.getItem('idioma'); } catch (e) { salvo = null; }
  ok(salvo === 'pt', 'a escolha fica guardada no navegador');

  montado = montar(original, 'pt-BR');
  await espera(400);
  ok(montado.doc.documentElement.lang === 'pt-BR', 'navegador em português abre o site em português');

  console.log('6. Categorias de visualização');
  montado = montar(original, 'pt-BR');
  await espera(400);
  doc = montado.doc;
  const vistas = [...doc.querySelectorAll('#vistas .vista')];
  ok(vistas.length === 4 && vistas[0].classList.contains('ativa'), 'quatro abas, "todos" ativa');
  const somaAbas = vistas.slice(1).reduce((s, b) => s + Number(b.querySelector('.vista-total').textContent), 0);
  ok(somaAbas === Number(vistas[0].querySelector('.vista-total').textContent),
     `as três categorias somam o total de "todos" (${somaAbas})`);
  ok(doc.querySelectorAll('#legenda-tempo span').length >= 3, 'legenda das camadas na linha do tempo');
  const totalAgentes = original.incidentes.filter((i) => i.papel.startsWith('agente_')).length;
  clique(montado.dom, vistas[1]);
  await espera(150);
  ok(doc.querySelectorAll('.incidente').length === totalAgentes,
     `aba de agentes mostra só agentes (${doc.querySelectorAll('.incidente').length} de ${totalAgentes})`);
  ok(doc.querySelectorAll('#filtro-papel .chip').length === 2, 'só os papéis de agente no filtro');
  ok(montado.dom.window.location.hash === '#agentes', 'endereço muda para #agentes');
  clique(montado.dom, doc.querySelectorAll('#vistas .vista')[2]);
  await espera(150);
  const totalHackers = original.incidentes.filter((i) => i.papel === 'ia_como_ferramenta').length;
  ok(doc.querySelectorAll('.incidente').length === totalHackers, `aba de hackers (${totalHackers})`);
  ok(doc.getElementById('filtro-papel').parentElement.hidden, 'filtro de papel some com um papel só');
  clique(montado.dom, doc.querySelectorAll('#vistas .vista')[3]);
  await espera(150);
  const totalContra = original.incidentes.filter((i) => i.papel === 'ataque_a_ia').length;
  ok(doc.querySelectorAll('.incidente').length === totalContra && montado.dom.window.location.hash === '#contra_ia',
     `aba de ataques contra IA (${totalContra}), com link #contra_ia`);
  ok(!montado.erros.length, `sem erro no console (${montado.erros.join(' | ') || 'nenhum'})`);

  console.log('7. Seletor de ordem');
  montado = montar(original, 'pt-BR');
  await espera(400);
  doc = montado.doc;
  const datas = () => [...doc.querySelectorAll('.incidente .data-incidente')].map((d) => d.getAttribute('datetime'));
  const maisRecente = original.incidentes.map((i) => i.ultima).sort().pop();
  ok(doc.getElementById('filtro-ordem').value === 'recentes', 'abre ordenado pelos mais recentes');
  ok(datas()[0] === maisRecente, `o topo é o incidente mais recente, de ${maisRecente} (${datas()[0]})`);
  const sel = doc.getElementById('filtro-ordem');
  sel.value = 'gravidade';
  sel.dispatchEvent(new montado.dom.window.Event('change', { bubbles: true }));
  await espera(150);
  const maisGrave = Math.max(...original.incidentes.map((i) => i.gravidade));
  ok(doc.querySelector('.incidente .selo').className.includes('g' + Math.round(maisGrave)),
     '"mais graves" põe no topo o incidente de maior gravidade');
  sel.value = 'recentes';
  sel.dispatchEvent(new montado.dom.window.Event('change', { bubbles: true }));
  await espera(150);
  ok(doc.querySelectorAll('.incidente').length === original.incidentes.length, 'a lista continua completa');
  clique(montado.dom, doc.querySelectorAll('#vistas .vista')[2]);
  await espera(150);
  ok(doc.getElementById('filtro-ordem').value === 'recentes', 'a ordem se mantém ao trocar de aba');

  console.log('8. Dados vazios não quebram a página');
  montado = montar({ gerado_em: original.gerado_em, totais: { noticias: 0 }, incidentes: [], repercussoes: [] });
  await espera(400);
  ok(!montado.erros.length, 'sem erro no console');
  ok(montado.doc.querySelector('.vazio') !== null, 'mensagem de lista vazia');

  console.log(`\n${res.filter(Boolean).length} de ${res.length} verificações passaram.`);
  process.exit(res.every(Boolean) ? 0 : 1);
})();
