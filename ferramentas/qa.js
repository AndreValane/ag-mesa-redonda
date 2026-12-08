/* ============================================================
 * qa.js — Teste de integração da página com Chrome headless
 * ------------------------------------------------------------
 * Abre index.html via file://, percorre todas as etapas, valida o
 * estado com APP.obterEstado(), verifica erros de console e salva
 * capturas de tela em %TEMP%\opencode\qa-*.png.
 *
 * Uso: node ferramentas/qa.js
 * Requer Google Chrome ou Microsoft Edge instalado.
 * ============================================================ */
'use strict';

const { spawn } = require('child_process');
const fs = require('fs');
const os = require('os');
const path = require('path');
const { pathToFileURL } = require('url');

const RAIZ = path.resolve(__dirname, '..');
const SAIDA = path.join(os.tmpdir(), 'opencode');
const CHROMES = [
  'C:\\Program Files\\Google\\Chrome\\Application\\chrome.exe',
  'C:\\Program Files (x86)\\Google\\Chrome\\Application\\chrome.exe',
  'C:\\Program Files (x86)\\Microsoft\\Edge\\Application\\msedge.exe',
  'C:\\Program Files\\Microsoft\\Edge\\Application\\msedge.exe'
];

function acharChrome() {
  for (const caminho of CHROMES) {
    if (fs.existsSync(caminho)) return caminho;
  }
  throw new Error('Chrome/Edge não encontrado.');
}

function dormir(ms) {
  return new Promise(resolve => setTimeout(resolve, ms));
}

async function tentarFetch(url, tentativas = 80) {
  let ultimoErro;
  for (let i = 0; i < tentativas; i++) {
    try {
      const resposta = await fetch(url);
      if (resposta.ok) return resposta;
    } catch (erro) {
      ultimoErro = erro;
    }
    await dormir(100);
  }
  throw ultimoErro || new Error('DevTools não respondeu: ' + url);
}

class CDP {
  constructor(ws) {
    this.ws = ws;
    this.id = 0;
    this.pendentes = new Map();
    this.eventos = [];
    ws.addEventListener('message', ev => {
      const msg = JSON.parse(ev.data);
      if (msg.id && this.pendentes.has(msg.id)) {
        const { resolve, reject } = this.pendentes.get(msg.id);
        this.pendentes.delete(msg.id);
        if (msg.error) reject(new Error(JSON.stringify(msg.error)));
        else resolve(msg.result);
      } else if (msg.method) {
        this.eventos.push(msg);
      }
    });
  }

  enviar(method, params = {}) {
    const id = ++this.id;
    return new Promise((resolve, reject) => {
      this.pendentes.set(id, { resolve, reject });
      this.ws.send(JSON.stringify({ id, method, params }));
    });
  }

  async avaliar(expressao, awaitPromise = false) {
    const resultado = await this.enviar('Runtime.evaluate', {
      expression: expressao,
      returnByValue: true,
      awaitPromise,
      userGesture: true
    });
    if (resultado.exceptionDetails) {
      throw new Error('Exceção ao avaliar: ' +
        (resultado.exceptionDetails.exception?.description || resultado.exceptionDetails.text));
    }
    return resultado.result.value;
  }
}

function assert(condicao, mensagem) {
  if (!condicao) throw new Error('FALHOU: ' + mensagem);
  console.log('  ok  ' + mensagem);
}

async function principal() {
  const chrome = acharChrome();
  const perfil = fs.mkdtempSync(path.join(os.tmpdir(), 'agqa-'));
  const porta = 9500 + Math.floor(Math.random() * 300);

  console.log('Chrome:', chrome);
  console.log('Porta DevTools:', porta);

  const processo = spawn(chrome, [
    '--headless=new',
    '--disable-gpu',
    '--hide-scrollbars',
    '--no-first-run',
    '--no-default-browser-check',
    '--disable-extensions',
    '--remote-debugging-port=' + porta,
    '--user-data-dir=' + perfil,
    '--window-size=1440,1280',
    'about:blank'
  ], { stdio: 'ignore' });

  let ws;
  try {
    const lista = await tentarFetch('http://127.0.0.1:' + porta + '/json/list');
    const alvos = await lista.json();
    const pagina = alvos.find(t => t.type === 'page');
    if (!pagina) throw new Error('Nenhuma página no DevTools.');

    ws = new WebSocket(pagina.webSocketDebuggerUrl);
    await new Promise((resolve, reject) => {
      ws.addEventListener('open', resolve, { once: true });
      ws.addEventListener('error', reject, { once: true });
    });

    const cdp = new CDP(ws);
    await cdp.enviar('Page.enable');
    await cdp.enviar('Runtime.enable');
    await cdp.enviar('Log.enable');

    const erros = [];
    cdp.ws.addEventListener('message', ev => {
      const msg = JSON.parse(ev.data);
      if (msg.method === 'Runtime.exceptionThrown') {
        erros.push('exceção: ' + (msg.params.exceptionDetails.exception?.description ||
          msg.params.exceptionDetails.text));
      }
      if (msg.method === 'Runtime.consoleAPICalled' &&
          (msg.params.type === 'error' || msg.params.type === 'assert')) {
        erros.push('console.' + msg.params.type + ': ' +
          msg.params.args.map(a => a.value || a.description || '').join(' '));
      }
      if (msg.method === 'Log.entryAdded' && msg.params.entry.level === 'error') {
        erros.push('log: ' + msg.params.entry.text);
      }
    });

    const url = pathToFileURL(path.join(RAIZ, process.env.PAGINA || 'index.html')).href;
    console.log('\nAbrindo', url);
    await cdp.enviar('Page.navigate', { url });
    await dormir(1500);

    console.log('\n[1] Carregamento e estrutura');
    const estrutura = await cdp.avaliar(`(() => {
      const ids = ['canvasMesa','canvasConvergencia','listaPopulacao','etapaTitulo',
        'detalhesEtapa','btnAvancar','btnAuto','btnReiniciar','heroMelhor','heroOtimo',
        'tabelaAfinidades','exCromossomo','exFitness','exResultado'];
      const faltando = ids.filter(id => !document.getElementById(id));
      return {
        pronto: document.readyState,
        faltando,
        passos: document.querySelectorAll('.passo[data-etapa]').length,
        title: document.title,
        scrollWidth: document.documentElement.scrollWidth,
        innerWidth: window.innerWidth,
        temAPP: typeof APP !== 'undefined',
        temAG: typeof AG !== 'undefined',
        temVIS: typeof VIS !== 'undefined',
        exemplos: ['exCromossomo','exFitness','exCruzamento','exMutacao','exResultado']
          .filter(id => { const el = document.getElementById(id); return el && el.textContent.trim().length > 10; }).length
      };
    })()`);

    assert(estrutura.pronto === 'complete', 'documento carregado');
    assert(estrutura.temAPP && estrutura.temAG && estrutura.temVIS, 'globais APP, AG e VIS definidos');
    assert(estrutura.faltando.length === 0, 'todos os IDs essenciais existem (' + estrutura.faltando.join(', ') + ')');
    assert(estrutura.passos === 8, 'stepper tem 8 etapas');
    assert(estrutura.exemplos === 5, 'exemplos da documentação preenchidos');
    assert(estrutura.scrollWidth <= estrutura.innerWidth + 2, 'sem rolagem horizontal na largura de 1440px');

    console.log('\n[2] Estado inicial');
    let estado = await cdp.avaliar('APP.obterEstado()');
    assert(estado.etapa === 'cromossomo', 'etapa inicial = cromossomo');
    assert(estado.geracao === 0, 'geração inicial = 0');
    assert(estado.otimo === 33, 'ótimo por força bruta = 33');

    const capturar = async (nome) => {
      const shot = await cdp.enviar('Page.captureScreenshot', {
        format: 'png', captureBeyondViewport: true
      });
      fs.writeFileSync(path.join(SAIDA, 'qa-' + nome + '.png'), Buffer.from(shot.data, 'base64'));
    };
    const capturarElemento = async (seletor, nome) => {
      const caixa = await cdp.avaliar(`(() => {
        const el = document.querySelector(${JSON.stringify(seletor)});
        if (!el) return null;
        const r = el.getBoundingClientRect();
        return { x: r.left + window.scrollX, y: r.top + window.scrollY,
                 width: r.width, height: r.height };
      })()`);
      if (!caixa) return;
      const shot = await cdp.enviar('Page.captureScreenshot', {
        format: 'png',
        captureBeyondViewport: true,
        clip: {
          x: Math.max(0, caixa.x - 8),
          y: Math.max(0, caixa.y - 8),
          width: caixa.width + 16,
          height: caixa.height + 16,
          scale: 1
        }
      });
      fs.writeFileSync(path.join(SAIDA, 'qa-' + nome + '.png'), Buffer.from(shot.data, 'base64'));
    };
    await capturar('01-inicial');
    await capturarElemento('#topo', '01-hero');
    await capturarElemento('#simulacao', '01-simulacao');
    for (const [id, nome] of [
      ['exCromossomo', 'doc-cromossomo'],
      ['exPopulacao', 'doc-populacao'],
      ['exFitness', 'doc-fitness'],
      ['exSelecao', 'doc-selecao'],
      ['exMutacao', 'doc-mutacao'],
      ['exSubstituicao', 'doc-substituicao'],
      ['exResultado', 'doc-resultado']
    ]) {
      await capturarElemento('#' + id, nome);
    }
    await capturarElemento('#tabelaAfinidades', 'doc-matriz');

    console.log('\n[3] Etapa 2 — população inicial');
    await cdp.avaliar(`APP.irPara('populacao')`);
    await dormir(300);
    estado = await cdp.avaliar('APP.obterEstado()');
    assert(estado.etapa === 'populacao', 'navegou para população');
    assert(estado.populacao.length === 10, 'população com 10 indivíduos');
    assert(estado.geracao === 1, 'geração 1 criada');
    assert(new Set(estado.populacao.map(i => i.cromossomo.join('-'))).size === 10,
      'população inicial sem cromossomos duplicados');
    assert(estado.populacao.every(i => i.cromossomo.length === 8 &&
      new Set(i.cromossomo).size === 8), 'todos os cromossomos são permutações válidas');

    // Clique em uma linha deve abrir o detalhamento do fitness daquele indivíduo
    const clicou = await cdp.avaliar(`(() => {
      const linha = document.querySelector('#listaPopulacao .pop-linha[role="button"]');
      if (!linha) return false;
      linha.click();
      return true;
    })()`);
    await dormir(250);
    const aposClique = await cdp.avaliar('APP.obterEstado()');
    assert(clicou && aposClique.etapa === 'fitness', 'clique na população abre o fitness do indivíduo');

    console.log('\n[4] Etapa 3 — fitness');
    await cdp.avaliar(`APP.irPara('fitness')`);
    await dormir(250);
    const fitnessTela = await cdp.avaliar(`(() => {
      const el = document.querySelector('#detalhesEtapa');
      return { texto: el ? el.innerText : '', total: document.querySelector('.fitness-total')?.textContent };
    })()`);
    assert(fitnessTela.total != null, 'total de fitness exibido na tela');
    assert(/Total/i.test(fitnessTela.texto), 'tabela de pares exibida');
    await capturar('02-fitness');
    await capturarElemento('#simulacao', '02-simulacao');

    console.log('\n[5] Etapa 4 — seleção');
    await cdp.avaliar(`APP.irPara('selecao')`);
    await dormir(250);
    const selecao = await cdp.avaliar(`(() => ({
      torneios: document.querySelectorAll('.torneio').length,
      pais: document.querySelectorAll('.selo--pai').length,
      texto: document.querySelector('#detalhesEtapa').innerText
    }))()`);
    assert(selecao.torneios >= 4, 'torneios exibidos');
    assert(selecao.pais >= 4, 'pais marcados com selo');
    await capturar('03-selecao');

    console.log('\n[6] Etapa 5 — cruzamento');
    await cdp.avaliar(`APP.irPara('cruzamento')`);
    await dormir(250);
    const cruzamento = await cdp.avaliar(`(() => ({
      p1: document.querySelectorAll('.gene--P1').length,
      p2: document.querySelectorAll('.gene--P2').length,
      texto: document.querySelector('#detalhesEtapa').innerText
    }))()`);
    assert(cruzamento.p1 > 0 && cruzamento.p2 > 0, 'chips de origem P1/P2 no cruzamento');
    assert(/Order Crossover|OX/i.test(cruzamento.texto), 'explicação do OX presente');
    await capturar('04-cruzamento');
    await capturarElemento('#simulacao', '04-simulacao');
    await capturarElemento('#exCruzamento', '04-doc-cruzamento');

    console.log('\n[7] Etapa 6 — mutação');
    await cdp.avaliar(`APP.irPara('mutacao')`);
    await dormir(250);
    const mutacao = await cdp.avaliar(`(() => ({
      texto: document.querySelector('#detalhesEtapa').innerText,
      chips: document.querySelectorAll('#detalhesEtapa .gene').length
    }))()`);
    assert(/Antes/i.test(mutacao.texto) && /Depois/i.test(mutacao.texto), 'antes/depois da mutação exibidos');
    assert(mutacao.chips >= 16, 'chips de antes e depois presentes');
    await capturar('05-mutacao');

    console.log('\n[8] Etapa 7 — nova geração');
    await cdp.avaliar(`APP.irPara('substituicao')`);
    await dormir(300);
    estado = await cdp.avaliar('APP.obterEstado()');
    assert(estado.geracao === 2, 'substituição criou a geração 2');
    assert(estado.populacao.length === 10, 'nova população com 10 indivíduos');
    const origem = await cdp.avaliar(`(() => ({
      elite: document.querySelectorAll('.selo--elite').length,
      filhos: document.querySelectorAll('.selo--filho').length
    }))()`);
    assert(origem.elite > 0, 'elite destacada');
    await capturar('06-substituicao');

    console.log('\n[9] Etapa 8 — resultado final');
    await cdp.avaliar(`APP.irPara('resultado')`);
    await dormir(500);
    estado = await cdp.avaliar('APP.obterEstado()');
    console.log('    melhor:', estado.melhorGlobal);
    console.log('    gerações:', estado.geracao, '| histórico:', estado.historico.length);
    assert(estado.melhorGlobal && estado.melhorGlobal.fitness === 33, 'resultado atinge o ótimo 33');
    assert(estado.geracao === 25, 'simulação concluída com 25 gerações');
    assert(estado.historico.length === 25, 'histórico com 25 gerações');
    const resultadoTela = await cdp.avaliar(`document.querySelector('#detalhesEtapa').innerText`);
    assert(/ótimo|otimo/i.test(resultadoTela), 'comentário do resultado presente');
    await capturar('07-resultado');
    await capturarElemento('#simulacao', '07-simulacao');

    console.log('\n[10] Canvas e gráfico renderizados');
    const pixels = await cdp.avaliar(`(() => {
      function naoVazio(id) {
        const c = document.getElementById(id);
        if (!c) return false;
        const ctx = c.getContext('2d');
        const d = ctx.getImageData(0, 0, c.width, c.height).data;
        let alfa = 0;
        for (let i = 3; i < d.length; i += 4) if (d[i] !== 0) { alfa++; if (alfa > 500) return true; }
        return false;
      }
      return { mesa: naoVazio('canvasMesa'), grafico: naoVazio('canvasConvergencia') };
    })()`);
    assert(pixels.mesa, 'canvas da mesa tem conteúdo');
    assert(pixels.grafico, 'gráfico de convergência tem conteúdo');

    console.log('\n[11] Reinício e configuração');
    await cdp.avaliar(`(() => {
      const ger = document.getElementById('cfgGeracoes');
      ger.value = '5';
      ger.dispatchEvent(new Event('change', { bubbles: true }));
    })()`);
    await dormir(300);
    estado = await cdp.avaliar('APP.obterEstado()');
    assert(estado.geracao === 0 && estado.etapa === 'cromossomo', 'mudança de configuração reinicia a simulação');
    assert(estado.cfg.geracoes === 5, 'novo número de gerações aplicado');
    await cdp.avaliar(`APP.irPara('resultado')`);
    await dormir(300);
    estado = await cdp.avaliar('APP.obterEstado()');
    assert(estado.geracao === 5, 'simulação respeita 5 gerações');
    assert(estado.melhorGlobal.fitness === 26,
      'melhora para 26 em 5 gerações (obtido: ' + estado.melhorGlobal.fitness + ')');

    console.log('\n[12] Modo automático (5 gerações, velocidade máxima)');
    await cdp.avaliar(`(() => {
      const vel = document.getElementById('cfgVelocidade');
      vel.value = '10';
      vel.dispatchEvent(new Event('change', { bubbles: true }));
      document.getElementById('cfgGeracoes').value = '5';
      document.getElementById('cfgGeracoes').dispatchEvent(new Event('change', { bubbles: true }));
    })()`);
    await dormir(300);
    const auto = await cdp.avaliar(`(async () => {
      APP.alternarAuto();
      const inicio = Date.now();
      while (APP.obterEstado().etapa !== 'resultado' && Date.now() - inicio < 20000) {
        await new Promise(function (r) { setTimeout(r, 200); });
      }
      return APP.obterEstado();
    })()`, true);
    assert(auto.etapa === 'resultado', 'modo automático termina no resultado');
    assert(auto.geracao === 5, 'modo automático executa a geração limite');
    assert(auto.auto === false, 'modo automático desliga ao final');

    console.log('\n[13] Layout mobile (390 px)');
    await cdp.enviar('Emulation.setDeviceMetricsOverride', {
      width: 390, height: 844, deviceScaleFactor: 1, mobile: true
    });
    await dormir(400);
    const mobile = await cdp.avaliar(`(() => ({
      scrollWidth: document.documentElement.scrollWidth,
      innerWidth: window.innerWidth,
      botaoVisivel: !!document.querySelector('.passo--ativo'),
      mesa: document.getElementById('canvasMesa').clientWidth
    }))()`);
    assert(mobile.scrollWidth <= mobile.innerWidth + 2,
      'sem rolagem horizontal em 390 px (scrollWidth ' + mobile.scrollWidth + ')');
    assert(mobile.botaoVisivel, 'stepper continua visível no mobile');
    assert(mobile.mesa > 200, 'mesa redimensionada no mobile (' + mobile.mesa + 'px)');

    await cdp.avaliar(`window.dispatchEvent(new Event('resize'))`);
    await dormir(700);
    const stepperMobile = await cdp.avaliar(`(() => {
      const trilha = document.querySelector('.trilha');
      const ativo = document.querySelector('.passo--ativo');
      if (!trilha || !ativo) return null;
      const rt = trilha.getBoundingClientRect();
      const ra = ativo.getBoundingClientRect();
      return {
        scrollLeft: trilha.scrollLeft,
        scrollWidth: trilha.scrollWidth,
        clientWidth: trilha.clientWidth,
        ativoEsq: ra.left,
        ativoDir: ra.right,
        trilhaEsq: rt.left,
        trilhaDir: rt.right,
        visivel: ra.left >= rt.left - 2 && ra.right <= rt.right + 2
      };
    })()`);
    assert(stepperMobile && stepperMobile.visivel,
      'passo ativo fica visível na trilha do mobile');
    assert(stepperMobile.scrollLeft > 0, 'trilha rolou até o passo ativo');
    const shotMobile = await cdp.enviar('Page.captureScreenshot', { format: 'png' });
    fs.writeFileSync(path.join(SAIDA, 'qa-08-mobile.png'), Buffer.from(shotMobile.data, 'base64'));
    await capturarElemento('#simulacao', '08-mobile-simulacao');
    await cdp.enviar('Emulation.clearDeviceMetricsOverride');
    await dormir(250);

    console.log('\n[14] Verificação de erros de console');
    const filtrados = erros.filter(e => !/favicon/i.test(e));
    if (filtrados.length) {
      filtrados.forEach(e => console.log('  ERRO:', e));
      throw new Error(filtrados.length + ' erro(s) de console.');
    }
    console.log('  ok  nenhum erro de console');

    console.log('\nCapturas salvas em:', SAIDA);
    console.log('TODOS OS TESTES PASSARAM');
  } finally {
    try { if (ws) ws.close(); } catch (_) {}
    try { processo.kill(); } catch (_) {}
  }
}

principal().catch(erro => {
  console.error('\n' + erro.message);
  process.exitCode = 1;
});
