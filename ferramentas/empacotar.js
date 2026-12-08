/* ============================================================
 * empacotar.js — Gera uma versão de arquivo único da página
 * ------------------------------------------------------------
 * Lê index.html, embute css/estilo.css e os scripts js/*.js e
 * grava TPA_AG_Mesa_Redonda.html na raiz do projeto.
 * Uso: node ferramentas/empacotar.js
 * ============================================================ */
'use strict';

const fs = require('fs');
const path = require('path');

const RAIZ = path.resolve(__dirname, '..');
const ORIGEM = path.join(RAIZ, 'index.html');
const DESTINO = path.join(RAIZ, 'TPA_AG_Mesa_Redonda.html');

let html = fs.readFileSync(ORIGEM, 'utf8');
let cssEmbutido = false;
let scripts = 0;

// Embute a folha de estilo local
html = html.replace(/<link\b[^>]*href=["']([^"']*estilo\.css)["'][^>]*>/gi, (original, href) => {
  const arquivo = path.join(RAIZ, href.replace(/^\.\//, ''));
  if (!fs.existsSync(arquivo)) {
    console.warn('CSS não encontrado:', arquivo);
    return original;
  }
  cssEmbutido = true;
  return '<style>\n' + fs.readFileSync(arquivo, 'utf8') + '\n</style>';
});

// Embute os scripts locais na ordem em que aparecem
html = html.replace(/<script\b([^>]*?)\bsrc=["']([^"']+)["']([^>]*)>\s*<\/script>/gi,
  (original, antes, src) => {
    const arquivo = path.join(RAIZ, src.replace(/^\.\//, ''));
    if (!fs.existsSync(arquivo)) {
      console.warn('JS não encontrado:', arquivo);
      return original;
    }
    const codigo = fs.readFileSync(arquivo, 'utf8');
    if (/<\/script>/i.test(codigo)) {
      throw new Error('O arquivo ' + src + ' contém a sequência </script>.');
    }
    scripts++;
    return '<script>\n' + codigo + '\n</script>';
  });

if (!cssEmbutido) throw new Error('Não encontrei o <link> do CSS em index.html.');
const restantes = html.match(/(?:src|href)=["'](?:\.\/)?(?:js|css)\//gi);
if (restantes) throw new Error('Ainda há referências locais não embutidas: ' + restantes.join(', '));

fs.writeFileSync(DESTINO, html, 'utf8');
const kb = (Buffer.byteLength(html, 'utf8') / 1024).toFixed(1);

console.log('Arquivo único gerado:', DESTINO);
console.log('CSS embutido: sim | scripts embutidos:', scripts, '| tamanho:', kb, 'KB');
