'use strict';
// Ponte entre o ERP (a página) e o programa. Roda isolada e só entrega o que o ERP precisa.
const { contextBridge, ipcRenderer } = require('electron');

// Lido uma vez e de forma síncrona, para o ERP já abrir com a chave do computador nos pedidos ao banco.
const info = ipcRenderer.sendSync('aparelho:info');

contextBridge.exposeInMainWorld('tramapackDesktop', Object.freeze({
  versao: info.versao,
  codigo: info.codigo,
  segredo: info.segredo,
  maquina: info.maquina,
  impressoras: () => ipcRenderer.invoke('impressao:listar'),
  imprimir: (opcoes) => ipcRenderer.invoke('impressao:imprimir', opcoes),
  gerarPdf: () => ipcRenderer.invoke('pdf:gerar'),
  gravarPdf: (opcoes) => ipcRenderer.invoke('pdf:gravar', opcoes),
}));
