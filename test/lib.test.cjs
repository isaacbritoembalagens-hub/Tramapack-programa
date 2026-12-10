'use strict';
const test = require('node:test');
const assert = require('node:assert/strict');
const { novoSegredo, codigoDoSegredo, origemPermitida, papelEmMicrometros, nomeDeArquivoPdf } = require('../lib.cjs');
const ERP = 'https://tramapack.isaacbrito-embalagens.workers.dev';

test('a chave tem 64 caracteres e o código segue o formato aceito pelo banco', () => {
  const s = novoSegredo(); assert.match(s, /^[0-9a-f]{64}$/);
  assert.match(codigoDoSegredo(s), /^TP-[A-Z0-9]{4}-[A-Z0-9]{4}-[A-Z0-9]{4}$/);
});
test('o mesmo segredo dá sempre o mesmo código; segredos diferentes dão códigos diferentes', () => {
  const a = novoSegredo(), b = novoSegredo(); assert.equal(codigoDoSegredo(a), codigoDoSegredo(a)); assert.notEqual(codigoDoSegredo(a), codigoDoSegredo(b));
});
test('a chave só sai para a página do próprio ERP', () => {
  assert.equal(origemPermitida(ERP + '/admin/aparelhos', ERP), true);
  assert.equal(origemPermitida('https://outro-site.com/', ERP), false);
  assert.equal(origemPermitida('https://tramapack.isaacbrito-embalagens.workers.dev.malicioso.com/', ERP), false);
  assert.equal(origemPermitida('lixo', ERP), false);
});
test('etiqueta 100 x 50 mm vira micrômetros; tamanho absurdo é recusado', () => {
  assert.deepEqual(papelEmMicrometros(100, 50), { width: 100000, height: 50000 });
  assert.equal(papelEmMicrometros(5, 50), null); assert.equal(papelEmMicrometros(100, 9000), null);
});

test('nome do PDF: tira o que o Windows não aceita e nunca fica vazio', () => {
  assert.equal(nomeDeArquivoPdf('Proposta P2612-0105 Rev1 - NAL do Brasil'), 'Proposta P2612-0105 Rev1 - NAL do Brasil');
  assert.equal(nomeDeArquivoPdf('a/b\\c:d*e?f"g<h>i|j'), 'a-b-c-d-e-f-g-h-i-j');
  assert.equal(nomeDeArquivoPdf('  ..  '), 'documento'); assert.equal(nomeDeArquivoPdf(undefined), 'documento'); assert.equal(nomeDeArquivoPdf('x'.repeat(300)).length, 120);
});
