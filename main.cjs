'use strict';
const { app, BrowserWindow, ipcMain, safeStorage, shell, Menu, dialog } = require('electron');
const { autoUpdater } = require('electron-updater');
const fs = require('node:fs');
const os = require('node:os');
const path = require('node:path');
const { novoSegredo, codigoDoSegredo, origemPermitida, papelEmMicrometros, nomeDeArquivoPdf } = require('./lib.cjs');

const { enderecoErp } = require('./config.json');
const empacotado = app.isPackaged;
// Atalho da TV da fábrica: acrescente --painel ao destino do atalho e o programa abre direto no painel.
const enderecoInicial = process.argv.includes('--painel') ? enderecoErp.replace(/\/$/, '') + '/producao/painel' : enderecoErp;

// Uma janela só por computador.
if (!app.requestSingleInstanceLock()) { app.quit(); }

/** Chave do computador: criada na primeira abertura e guardada cifrada pelo Windows (DPAPI), ligada a este usuário e a esta máquina. */
function lerOuCriarSegredo() {
  const arquivo = path.join(app.getPath('userData'), 'aparelho.bin');
  try {
    const bruto = fs.readFileSync(arquivo);
    const texto = safeStorage.isEncryptionAvailable() ? safeStorage.decryptString(bruto) : bruto.toString('utf8');
    if (/^[0-9a-f]{64}$/.test(texto)) return texto;
  } catch { /* primeira abertura, ou arquivo ilegível: cria uma chave nova (o computador volta a aguardar liberação) */ }
  const segredo = novoSegredo();
  fs.mkdirSync(path.dirname(arquivo), { recursive: true });
  fs.writeFileSync(arquivo, safeStorage.isEncryptionAvailable() ? safeStorage.encryptString(segredo) : Buffer.from(segredo, 'utf8'), { mode: 0o600 });
  return segredo;
}

let janela = null;
let segredo = null;

function criarJanela() {
  janela = new BrowserWindow({
    width: 1366, height: 820, minWidth: 1024, minHeight: 640, show: false, title: 'Tramapack ERP', backgroundColor: '#f4f6f8',
    // Sem barra de título: os botões da janela (minimizar, maximizar, fechar) ficam sobre o cabeçalho do ERP.
    titleBarStyle: 'hidden', titleBarOverlay: { color: '#ffffff', symbolColor: '#1f2933', height: 36 },
    icon: path.join(__dirname, 'icon.png'),
    webPreferences: { preload: path.join(__dirname, 'preload.cjs'), contextIsolation: true, nodeIntegration: false, sandbox: true, devTools: !empacotado },
  });
  janela.once('ready-to-show', () => { janela.maximize(); janela.show(); });

  // Links para fora do ERP abrem no navegador; dentro do ERP, na própria janela.
  janela.webContents.setWindowOpenHandler(({ url }) => {
    if (origemPermitida(url, enderecoErp)) return { action: 'allow' };
    if (/^https?:/i.test(url)) void shell.openExternal(url);
    return { action: 'deny' };
  });
  janela.webContents.on('will-navigate', (e, url) => {
    if (url.startsWith('tramapack-retry://')) { e.preventDefault(); void janela.loadURL(enderecoInicial); return; }
    if (!origemPermitida(url, enderecoErp) && !url.startsWith('file:')) { e.preventDefault(); if (/^https?:/i.test(url)) void shell.openExternal(url); }
  });
  // Sem internet ou ERP fora do ar: mostra aviso com botão de tentar de novo.
  let nova = null;
  janela.webContents.on('did-fail-load', (_e, codigo, _desc, url, principal) => {
    if (!principal || codigo === -3 || url.startsWith('file:')) return;
    void janela.loadFile(path.join(__dirname, 'offline.html'));
    clearTimeout(nova); nova = setTimeout(() => { if (janela && !janela.isDestroyed()) void janela.loadURL(enderecoInicial); }, 15000); // tenta sozinho de novo
  });
  // F5 / Ctrl+R recarrega; Ctrl+Shift+R recarrega ignorando o cache (como no navegador).
  janela.webContents.on('before-input-event', (e, input) => {
    if (input.type !== 'keyDown') return;
    const ctrl = input.control || input.meta;
    if (input.key === 'F11') { e.preventDefault(); janela.setFullScreen(!janela.isFullScreen()); return; }
    if (input.key === 'F5' || (ctrl && input.key.toLowerCase() === 'r')) { e.preventDefault(); if (input.shift || ctrl) janela.webContents.reloadIgnoringCache(); else janela.webContents.reload(); }
  });
  void janela.loadURL(enderecoInicial);
}

// A chave só sai para a página do próprio ERP.
function daPaginaDoErp(event) { try { return origemPermitida(event.senderFrame.url, enderecoErp); } catch { return false; } }

ipcMain.on('aparelho:info', event => {
  if (!daPaginaDoErp(event)) { event.returnValue = { versao: app.getVersion(), codigo: '', segredo: '', maquina: '' }; return; }
  event.returnValue = { versao: app.getVersion(), codigo: codigoDoSegredo(segredo), segredo, maquina: os.hostname() };
});

ipcMain.handle('impressao:listar', async event => {
  if (!daPaginaDoErp(event)) return [];
  const lista = await event.sender.getPrintersAsync();
  return lista.map(p => ({ nome: p.name, padrao: !!p.isDefault }));
});

/** Impressão direta, sem a janela de impressão: impressora escolhida e tamanho do papel em milímetros (ex.: 100 x 50). */
ipcMain.handle('impressao:imprimir', (event, opcoes) => {
  if (!daPaginaDoErp(event)) return { ok: false, erro: 'Origem não permitida.' };
  const papel = papelEmMicrometros(opcoes && opcoes.larguraMm, opcoes && opcoes.alturaMm);
  if (!papel) return { ok: false, erro: 'Tamanho de etiqueta inválido.' };
  const copias = Math.min(Math.max(parseInt(opcoes.copias, 10) || 1, 1), 99);
  return new Promise(resolve => {
    event.sender.print({ silent: true, printBackground: true, deviceName: String(opcoes.impressora || ''), pageSize: papel, margins: { marginType: 'none' }, copies: copias },
      (ok, motivo) => resolve(ok ? { ok: true } : { ok: false, erro: motivo || 'A impressora não aceitou o trabalho.' }));
  });
});

/** Salvar PDF: o ERP monta a página no layout de impressão, pede o PDF (gerar) e só depois pede para gravar (gravar), assim a janela de salvar não aparece sobre a folha. */
ipcMain.handle('pdf:gerar', async event => {
  if (!daPaginaDoErp(event)) return { ok: false, erro: 'Origem não permitida.' };
  try { const dados = await event.sender.printToPDF({ printBackground: true, preferCSSPageSize: true, pageSize: 'A4' }); return { ok: true, bytes: new Uint8Array(dados) }; }
  catch { return { ok: false, erro: 'Não foi possível gerar o PDF.' }; }
});
ipcMain.handle('pdf:gravar', async (event, opcoes) => {
  if (!daPaginaDoErp(event)) return { ok: false, erro: 'Origem não permitida.' };
  const bytes = opcoes && opcoes.bytes;
  if (!(bytes instanceof Uint8Array) || bytes.length === 0 || bytes.length > 50 * 1024 * 1024) return { ok: false, erro: 'PDF inválido.' };
  const nome = nomeDeArquivoPdf(opcoes.nome);
  const r = await dialog.showSaveDialog(janela, { title: 'Salvar PDF', defaultPath: path.join(app.getPath('documents'), nome + '.pdf'), filters: [{ name: 'PDF', extensions: ['pdf'] }] });
  if (r.canceled || !r.filePath) return { ok: false, cancelado: true };
  try { fs.writeFileSync(r.filePath, Buffer.from(bytes)); shell.showItemInFolder(r.filePath); return { ok: true, caminho: r.filePath }; }
  catch { return { ok: false, erro: 'Não foi possível gravar o arquivo nessa pasta.' }; }
});

/** Atualização automática: confere ao abrir e a cada hora; baixa em segundo plano e avisa quando está pronta. */
function iniciarAtualizacao() {
  if (!empacotado) return;
  autoUpdater.autoDownload = true; autoUpdater.autoInstallOnAppQuit = true;
  let versaoPronta = null; let perguntando = false;
  const perguntar = () => {
    if (!versaoPronta || perguntando || !janela || janela.isDestroyed()) return;
    perguntando = true;
    dialog.showMessageBox(janela, { type: 'info', buttons: ['Reiniciar agora', 'Depois'], defaultId: 0, cancelId: 1, title: 'Atualização do Tramapack ERP', message: `A versão ${versaoPronta} está pronta.`, detail: 'Salve o que estiver aberto e reinicie para usar a versão nova. Se escolher "Depois", o programa pergunta de novo em 30 minutos e instala ao ser fechado.' })
      .then(r => { perguntando = false; if (r.response === 0) autoUpdater.quitAndInstall(); }).catch(() => { perguntando = false; });
  };
  autoUpdater.on('update-downloaded', info => { versaoPronta = info.version; perguntar(); });
  setInterval(perguntar, 30 * 60 * 1000); // quem escolheu "Depois" é lembrado: todos os computadores devem ficar na mesma versão
  autoUpdater.on('error', () => { /* sem internet ou sem versão nova: tenta de novo mais tarde */ });
  const verificar = () => { autoUpdater.checkForUpdates().catch(() => undefined); };
  setTimeout(verificar, 15000); setInterval(verificar, 60 * 60 * 1000);
}

app.on('second-instance', (_e, argv) => { if (janela) { if (argv.includes('--painel')) void janela.loadURL(enderecoErp.replace(/\/$/, '') + '/producao/painel'); if (janela.isMinimized()) janela.restore(); janela.focus(); } });
app.whenReady().then(() => {
  Menu.setApplicationMenu(null);
  segredo = lerOuCriarSegredo();
  criarJanela();
  iniciarAtualizacao();
});
app.on('window-all-closed', () => app.quit());
