'use strict';
// Funções puras do programa Windows (sem Electron), para poderem ser testadas.
const crypto = require('node:crypto');

const ALFABETO = 'ABCDEFGHIJKLMNOPQRSTUVWXYZ234567';

/** Chave secreta do computador: 32 bytes aleatórios em hexadecimal (64 caracteres). */
function novoSegredo() { return crypto.randomBytes(32).toString('hex'); }

/** Código curto que aparece na tela e na lista da gerência. Sai do segredo, então não se repete entre computadores. Ex.: TP-7K2M-91QF-XXXX */
function codigoDoSegredo(segredo) {
  const h = crypto.createHash('sha256').update(String(segredo), 'utf8').digest();
  let s = ''; for (let i = 0; i < 12; i++) s += ALFABETO[h[i] % ALFABETO.length];
  return `TP-${s.slice(0, 4)}-${s.slice(4, 8)}-${s.slice(8, 12)}`;
}

/** Só o endereço do ERP pode falar com a chave do computador. */
function origemPermitida(urlDaPagina, enderecoErp) {
  try { return new URL(urlDaPagina).origin === new URL(enderecoErp).origin; } catch { return false; }
}

/** Tamanho de papel em micrômetros (é a unidade que o Electron pede para tamanho personalizado). */
function papelEmMicrometros(larguraMm, alturaMm) {
  const l = Number(larguraMm), a = Number(alturaMm);
  if (!(l >= 20 && l <= 220) || !(a >= 10 && a <= 400)) return null;
  return { width: Math.round(l * 1000), height: Math.round(a * 1000) };
}

/** Nome de arquivo seguro para o Windows (sem \\ / : * ? " < > | nem caracteres de controle), com no máximo 120 letras. */
function nomeDeArquivoPdf(nome) {
  const s = String(nome == null ? '' : nome).replace(/[\\/:*?"<>|\u0000-\u001f]/g, '-').replace(/\s+/g, ' ').trim().replace(/[. ]+$/, '').slice(0, 120).trim();
  return s || 'documento';
}
module.exports = { novoSegredo, codigoDoSegredo, origemPermitida, papelEmMicrometros, nomeDeArquivoPdf };
