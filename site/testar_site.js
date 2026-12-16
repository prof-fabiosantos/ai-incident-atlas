/* Testa as funções de dados do site, sem navegador:  node site/testar_site.js  */
const fs = require('fs');
const a = require('./app.js');
const caminho = __dirname + '/dados.json';
if (!fs.existsSync(caminho)) {
  console.error('Não encontrei o dados.json nesta pasta.\n' +
    'Ele é gerado pelo exportador, na pasta do observatorio.py:\n' +
    '    python exportar.py ' + __dirname);
  process.exit(1);
}
const dados = JSON.parse(fs.readFileSync(caminho, 'utf8'));
const res = [];
const ok = (c, m) => { console.log((c ? '  OK     ' : '  FALHOU ') + m); res.push(!!c); };

const todos = { papeis: [], confirmacao: 'todas', empresa: 'todas', pais: null };
ok(a.aplicarFiltros(dados.incidentes, todos).length === dados.incidentes.length, 'sem filtro mostra tudo');
const oficiais = a.aplicarFiltros(dados.incidentes, { ...todos, confirmacao: 'oficial' });
ok(oficiais.every(i => i.confirmacao === 'oficial'), `filtro "só oficial" (${oficiais.length})`);
const umaEmpresa = dados.incidentes[0].empresa;
ok(a.aplicarFiltros(dados.incidentes, { ...todos, empresa: umaEmpresa }).every(i => i.empresa === umaEmpresa),
   `filtro por empresa (${umaEmpresa})`);
ok(a.aplicarFiltros(dados.incidentes, { ...todos, papeis: ['agente_em_teste'] })
    .every(i => i.papel === 'agente_em_teste'), 'filtro por papel');

const paises = a.contarPorPais(dados.incidentes);
ok(paises.every(p => p.numerico && p.total > 0), `contagem por país (${JSON.stringify(paises)})`);
ok(!paises.some(p => p.pais === 'nao_informado' || p.pais === 'global'), 'país não informado fica fora do mapa');
const comPais = paises[0];
if (comPais) {
  const filtrado = a.aplicarFiltros(dados.incidentes, { ...todos, pais: comPais.pais });
  ok(filtrado.length === comPais.total, `clicar no país filtra (${comPais.nome}: ${filtrado.length})`);
}

const semanas = a.porSemana(dados.incidentes);
ok(semanas.length > 0 && semanas.every(s => /^\d{4}-\d{2}-\d{2}$/.test(s.semana)), `série semanal (${semanas.length} semanas)`);
ok(semanas.reduce((s, x) => s + x.total, 0) === dados.incidentes.filter(i => i.primeira).length,
   'nenhum incidente se perde na série');
ok(new Date(semanas[0].semana + 'T00:00:00Z').getUTCDay() === 1, 'semanas começam na segunda-feira');
ok(a.periodoDaSemana('2026-12-14', 'pt') === '14–20/12' && a.periodoDaSemana('2026-11-30', 'pt') === '30/11–06/12'
   && a.periodoDaSemana('2026-12-14', 'en') === '12/14–20' && a.periodoDaSemana('2026-12-28', 'en') === '12/28–01/03',
   'rótulo do eixo com o período da semana, de segunda a domingo');
const ateDepois = a.porSemana([{ primeira: '2026-12-01' }], '2026-12-14T17:40:06+00:00');
ok(ateDepois.map(s => s.semana + ':' + s.total).join() === '2026-11-30:1,2026-12-07:0,2026-12-14:0',
   'a série vai até a semana da última coleta, com zero onde não há incidente');
ok(a.porSemana([{ primeira: '2026-12-14' }], '2026-12-01T00:00:00+00:00').length === 1 && !a.porSemana([], '2026-12-14').length,
   'a data da coleta não corta nem inventa semanas');

const casos = a.agruparPorCaso(dados.incidentes);
ok(casos.reduce((s, c) => s + c.incidentes.length, 0) === dados.incidentes.length, `agrupamento por caso (${casos.length} casos)`);
ok(a.nivel(3.0).nome === 'Várias organizações' && a.nivel(0).indice === 0, 'rótulos de gravidade');
ok(a.chaveNumerica('076') === '76' && a.chaveNumerica(null) === null, 'código do país normalizado para o mapa');

console.log('categorias');
const agentes = a.aplicarFiltros(dados.incidentes, { ...todos, categoria: 'agentes' });
const hackers = a.aplicarFiltros(dados.incidentes, { ...todos, categoria: 'hackers' });
ok(agentes.length > 0 && agentes.every(i => ['agente_em_teste', 'agente_em_producao'].includes(i.papel)),
   `categoria "ataques de agentes de IA" (${agentes.length})`);
ok(hackers.length > 0 && hackers.every(i => i.papel === 'ia_como_ferramenta'),
   `categoria "hackers que usaram IA" (${hackers.length})`);
const contraIa = a.aplicarFiltros(dados.incidentes, { ...todos, categoria: 'contra_ia' });
ok(contraIa.every(i => i.papel === 'ataque_a_ia'), `categoria "ataques contra IA" (${contraIa.length})`);
ok(!agentes.some(i => hackers.includes(i) || contraIa.includes(i)) && !hackers.some(i => contraIa.includes(i)),
   'as três categorias não se sobrepõem');
const outros = dados.incidentes.filter(i => a.categoriaDe(i.papel) === 'outros').length;
ok(agentes.length + hackers.length + contraIa.length + outros === dados.incidentes.length,
   `as categorias somam o total (${agentes.length} + ${hackers.length} + ${contraIa.length}`
   + `${outros ? ' + ' + outros + ' outros' : ''} = ${dados.incidentes.length})`);
ok(a.aplicarFiltros(dados.incidentes, { ...todos, categoria: 'todas' }).length === dados.incidentes.length,
   '"todos" mostra tudo');
ok(a.categoriaDe('ataque_a_ia') === 'contra_ia' && a.categoriaDe('agente_em_teste') === 'agentes'
   && a.categoriaDe('desdobramento') === 'outros', 'papel inesperado cai em "outros"');
const semanasCat = a.porSemana(dados.incidentes);
ok(semanasCat.every(s => s.agentes + s.hackers + s.contra_ia + s.outros === s.total), 'a semana soma as camadas');
ok(a.categoriaDoEndereco('#hackers') === 'hackers' && a.categoriaDoEndereco('#xyz') === 'todas'
   && a.categoriaDoEndereco('') === 'todas', 'categoria lida do endereço (#hackers)');

console.log('ordem');
const graves = a.ordenarIncidentes(dados.incidentes, 'gravidade');
ok(graves.every((i, n) => !n || graves[n - 1].gravidade >= i.gravidade), 'mais graves primeiro');
const recentes = a.ordenarIncidentes(dados.incidentes, 'recentes');
ok(recentes.every((i, n) => !n || (recentes[n - 1].ultima || '') >= (i.ultima || '')),
   `mais recentes primeiro (topo: ${recentes[0].ultima})`);
const primeiroAntes = dados.incidentes[0].id;
a.ordenarIncidentes(dados.incidentes, 'recentes');
ok(recentes.length === dados.incidentes.length && graves.length === dados.incidentes.length
   && dados.incidentes[0].id === primeiroAntes, 'ordenar não perde incidentes nem altera os dados');

console.log('idiomas');
ok(a.detectarIdioma(null, 'pt-BR') === 'pt' && a.detectarIdioma(null, 'en-US') === 'en'
   && a.detectarIdioma(null, 'fr-FR') === 'en', 'idioma detectado pelo navegador');
ok(a.detectarIdioma('en', 'pt-BR') === 'en', 'a escolha do usuário vence a do navegador');
const chavesPt = Object.keys(a.TEXTOS.pt).sort();
const chavesEn = Object.keys(a.TEXTOS.en).sort();
ok(JSON.stringify(chavesPt) === JSON.stringify(chavesEn),
   `os dois dicionários têm as mesmas chaves (${chavesPt.length})`);
const faltando = chavesPt.filter((k) => a.TEXTOS.en[k] === undefined || a.TEXTOS.en[k] === '');
ok(!faltando.length, `nenhuma tradução vazia (${faltando.join(', ') || 'nenhuma'})`);
['papeis', 'confirmacoes', 'empresas', 'defasagens', 'vistas', 'categorias'].forEach((grupo) => {
  const p = Object.keys(a.TEXTOS.pt[grupo]).sort().join(',');
  const e = Object.keys(a.TEXTOS.en[grupo]).sort().join(',');
  ok(p === e, `mesmas opções em ${grupo}`);
});
ok(a.TEXTOS.pt.niveis.length === 5 && a.TEXTOS.en.niveis.length === 5, 'cinco níveis de gravidade nos dois');
a.definirIdioma('en');
ok(a.nivel(3).nome === 'Several organisations', 'rótulo de gravidade em inglês');
a.definirIdioma('pt');
ok(a.nivel(3).nome === 'Várias organizações', 'rótulo de gravidade em português');

console.log(`\n${res.filter(Boolean).length} de ${res.length} verificações passaram.`);
process.exit(res.every(Boolean) ? 0 : 1);

