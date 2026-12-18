import test from 'node:test';
import assert from 'node:assert/strict';
import { PRODUTOS, CATEGORIAS, TIPOS } from '../src/data.js';
import * as L from '../src/logic.js';

const by = (s) => PRODUTOS.find((p) => p.slug === s);

test('catálogo oficial completo e consistente', () => {
  assert.equal(PRODUTOS.length, 55);
  assert.equal(new Set(PRODUTOS.map((p) => p.slug)).size, 55);
  for (const p of PRODUTOS) {
    assert.ok(p.nome && p.descricao && p.url.startsWith('https://montana.com.br/produto/'));
    assert.ok(CATEGORIAS[p.categoria], 'categoria ' + p.categoria);
    assert.ok(TIPOS[p.tipo], 'tipo ' + p.tipo);
  }
});

test('normalizar remove acentos e caixa', () => {
  assert.equal(L.normalizar('  Poliuretânico  '), 'poliuretanico');
  assert.equal(L.normalizar(null), '');
});

test('busca ignora acentos e procura em nome e descrição', () => {
  assert.ok(L.filtrar(PRODUTOS, { q: 'poliuretanico' }).some((p) => p.slug === 'verniz-poliuretanico'));
  assert.ok(L.filtrar(PRODUTOS, { q: 'CUPINS' }).some((p) => p.slug === 'pentox-aerossol'));
  assert.equal(L.filtrar(PRODUTOS, { q: 'xyzinexistente' }).length, 0);
  assert.equal(L.filtrar(PRODUTOS, {}).length, 55);
});

test('filtros de categoria, tipo e uso combinam', () => {
  const r = L.filtrar(PRODUTOS, { categoria: 'madeira', tipo: 'verniz' });
  assert.ok(r.length >= 5 && r.every((p) => p.categoria === 'madeira' && p.tipo === 'verniz'));
  const m = L.filtrar(PRODUTOS, { superficie: 'mesa' });
  assert.ok(m.every((p) => L.superficiesDe(p).includes('mesa')) && m.length > 10);
  assert.equal(L.filtrar(PRODUTOS, { categoria: 'tecido', tipo: 'verniz' }).length, 0);
});

test('superfícies indicadas por tipo', () => {
  assert.deepEqual(L.superficiesDe(by('verniz-premium-copal')), ['mesa', 'porta']);
  assert.deepEqual(L.superficiesDe(by('osmose-ti-20')), []);
  assert.deepEqual(L.superficiesDe(by('helptex')), []);
});

test('texto de indicação de uso', () => {
  assert.match(L.indicacaoDeUso(by('laca-pu')), /mesa e porta/i);
  assert.match(L.indicacaoDeUso(by('osmose-ti-20')), /industrial/i);
  assert.match(L.indicacaoDeUso(by('helptex')), /não é indicado/i);
  assert.match(L.indicacaoDeUso(by('massa')), /preparo/i);
});

test('rótulos de brilho e limites', () => {
  assert.equal(L.rotuloBrilho(0), 'Fosco');
  assert.equal(L.rotuloBrilho(30), 'Acetinado');
  assert.equal(L.rotuloBrilho(60), 'Semibrilho');
  assert.equal(L.rotuloBrilho(95), 'Brilhante');
  assert.equal(L.limitarBrilho(by('osmocolor-deck'), 100), 60);
  assert.equal(L.limitarBrilho(by('verniz-premium-copal'), 5), 20);
  assert.equal(L.limitarBrilho(by('laca-pu'), 50), 50);
  assert.equal(L.limitarBrilho(by('laca-pu'), 'abc'), L.brilhoPadrao(by('laca-pu')));
});

test('simuláveis: acabamentos e fundos de mesa/porta', () => {
  const sim = PRODUTOS.filter(L.simulavel);
  assert.ok(sim.length >= 20);
  assert.ok(sim.every((p) => ['verniz', 'stain', 'laca', 'tingidor', 'preparador'].includes(p.tipo)));
  assert.equal(L.simulavel(by('osmose-ti-20')), false);
});

test('paleta por tipo de produto', () => {
  assert.ok(L.paletaDe(by('laca-pu')).length >= 6);
  assert.ok(L.paletaDe(by('osmocolor-deck')).length >= 3);
  assert.equal(L.paletaDe(by('primer')).length, 1);
  assert.ok(L.paletaDe(by('laca-pu')).every((c) => c.id && /^#[0-9a-f]{6}$/i.test(c.hex)));
});

test('simulação: laca é opaca, verniz mantém o veio da madeira', () => {
  const laca = L.simular(by('laca-pu'), 'branco', 50);
  const verniz = L.simular(by('verniz-premium-copal'), 'mel', 50);
  assert.equal(laca.opaco, true);
  assert.equal(verniz.opaco, false);
  assert.equal(L.simular(by('osmose-ti-20'), 'x', 50), null);
});

test('simulação: mais brilho reduz a rugosidade e aumenta o verniz', () => {
  const p = by('laca-pu');
  const a = L.simular(p, 'grafite', 10);
  const b = L.simular(p, 'grafite', 90);
  assert.ok(b.rugosidade < a.rugosidade);
  assert.ok(b.clearcoat > a.clearcoat);
  assert.ok(a.rugosidade >= 0.05 && a.rugosidade <= 1);
});

test('simulação: cor desconhecida cai na primeira da paleta', () => {
  const s = L.simular(by('laca-pu'), 'nao-existe', 50);
  assert.equal(s.cor, L.paletaDe(by('laca-pu'))[0].hex);
});

test('estado do link: codifica e decodifica', () => {
  const e = { produto: 'laca-pu', cor: 'azul', brilho: 70, superficie: 'porta' };
  const h = L.codificarEstado(e);
  assert.match(h, /^#/);
  assert.deepEqual(L.decodificarEstado(h), e);
});

test('estado do link: entradas inválidas voltam ao padrão', () => {
  const d = L.decodificarEstado('#p=nao-existe&c=zzz&b=999&s=teto');
  assert.ok(L.simulavel(PRODUTOS.find((p) => p.slug === d.produto)));
  assert.equal(d.superficie, 'ambas');
  assert.ok(d.brilho >= 0 && d.brilho <= 100);
  assert.deepEqual(L.decodificarEstado(''), L.estadoPadrao());
});

test('WhatsApp oficial com mensagem codificada e link da combinação', () => {
  const e = { produto: 'laca-pu', cor: 'azul', brilho: 70, superficie: 'porta' };
  const u = L.linkWhatsApp(e, 'https://exemplo.test/');
  assert.ok(u.startsWith('https://wa.me/5511988029913?text='));
  const txt = decodeURIComponent(u.split('text=')[1]);
  assert.match(txt, /Laca Poliuretano/);
  assert.match(txt, /Azul/);
  assert.match(txt, /https:\/\/exemplo\.test\/#p=laca-pu/);
});

test('resumo da combinação', () => {
  const t = L.resumo({ produto: 'verniz-premium-copal', cor: 'mel', brilho: 80, superficie: 'ambas' });
  assert.match(t, /Verniz Premium Copal/);
  assert.match(t, /Mel/);
  assert.match(t, /Brilhante/);
});
