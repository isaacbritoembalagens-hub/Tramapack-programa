# Tramapack — programa Windows do ERP

Repositório **público** só com o programa Windows (janela do ERP). Ele não contém dados, senhas nem o código do ERP: apenas abre o endereço configurado em `config.json`.

- Janela própria do ERP, com **chave do computador** (a gerência libera/bloqueia aparelhos em Administração → Aparelhos) e **impressão direta** na etiquetadora.
- **Atualização automática**: o programa confere novas versões ao abrir e a cada 4 horas, baixa em segundo plano e avisa quando está pronta.
- Instalador: aba **Releases** (último `.exe`). Gerar uma versão nova: Actions → Instalador → Run workflow.
- Testar localmente: `npm install && npm start` · testes: `npm test`.
