/* ============================================================
 * app.js — Controlador da simulação
 * ------------------------------------------------------------
 * Liga o motor genético (AG) à visualização (VIS) e ao HTML.
 * Mantém o estado da execução, conduz as etapas passo a passo,
 * o modo automático e os exemplos da seção teórica.
 * ============================================================ */
var APP = (function () {
  'use strict';

  /* ----------------------------------------------------------
   * Constantes
   * ---------------------------------------------------------- */
  var ETAPAS = [
    {
      id: 'cromossomo',
      titulo: 'Cromossomo',
      descricao: 'Cada indivíduo é uma permutação dos convidados: a ordem em que eles se sentam ao redor da mesa.'
    },
    {
      id: 'populacao',
      titulo: 'População inicial',
      descricao: 'Um conjunto de arranjos aleatórios e distintos forma a população que vai evoluir.'
    },
    {
      id: 'fitness',
      titulo: 'Função de fitness',
      descricao: 'O fitness soma as afinidades de todos os pares vizinhos. Como a mesa é circular, o último também é vizinho do primeiro.'
    },
    {
      id: 'selecao',
      titulo: 'Seleção',
      descricao: 'Seleção por torneio: sorteamos alguns indivíduos e o de maior afinidade vence. Repetimos até obter os pais.'
    },
    {
      id: 'cruzamento',
      titulo: 'Cruzamento',
      descricao: 'Cruzamento OX (Order Crossover): dois cortes definem um trecho copiado de um pai; o restante é preenchido com a ordem do outro pai, sem repetir convidados.'
    },
    {
      id: 'mutacao',
      titulo: 'Mutação',
      descricao: 'Mutação por troca: dois convidados trocam de assento. É aplicada a cada filho com a probabilidade configurada.'
    },
    {
      id: 'substituicao',
      titulo: 'Nova geração',
      descricao: 'A nova população combina os melhores da geração anterior (elitismo), os filhos e os melhores remanescentes.'
    },
    {
      id: 'resultado',
      titulo: 'Resultado final',
      descricao: 'Melhor arranjo encontrado em toda a execução, comparado ao ótimo global obtido por força bruta.'
    }
  ];

  var CONFIG_PADRAO = {
    tamanhoPopulacao: 10,
    taxaMutacao: 0.15,
    geracoes: 25,
    velocidade: 5,
    tamanhoTorneio: 3,
    elitismo: 2,
    semente: 67
  };

  // Atraso do modo automático por nível de velocidade (1 = lento, 10 = rápido)
  var ATRASOS = [0, 1600, 1300, 1050, 850, 650, 500, 380, 280, 200, 120];
  var ROTULOS_VELOCIDADE = ['', 'Muito lento', 'Lento', 'Lento', 'Normal', 'Normal',
    'Rápido', 'Rápido', 'Muito rápido', 'Muito rápido', 'Instantâneo'];

  var CROMOSSOMO_EXEMPLO = [3, 1, 5, 2, 4, 0, 7, 6];

  /* ----------------------------------------------------------
   * Estado
   * ---------------------------------------------------------- */
  var estado = {
    cfg: Object.assign({}, CONFIG_PADRAO),
    rng: null,
    populacao: [],
    geracao: 0,
    etapa: 'cromossomo',
    foco: 0,
    historico: [],
    melhorGlobal: null,
    artefatos: { selecao: null, cruzamento: null, mutacao: null, substituicao: null },
    auto: false,
    timerAuto: null,
    otimo: DADOS.otimo.fitness,
    iniciado: false,
    ultimaEtapaCentralizada: null
  };

  var refs = {};
  var timerAviso = null;
  var timerResize = null;

  /* ----------------------------------------------------------
   * Utilidades
   * ---------------------------------------------------------- */
  function $(id) {
    return document.getElementById(id);
  }

  function esc(valor) {
    return String(valor).replace(/[&<>"']/g, function (c) {
      return { '&': '&amp;', '<': '&lt;', '>': '&gt;', '"': '&quot;', "'": '&#39;' }[c];
    });
  }

  function limitar(valor, minimo, maximo) {
    return Math.max(minimo, Math.min(maximo, valor));
  }

  function media(lista) {
    if (!lista.length) return 0;
    return lista.reduce(function (soma, v) { return soma + v; }, 0) / lista.length;
  }

  function arredondar(valor, casas) {
    var f = Math.pow(10, casas == null ? 1 : casas);
    return Math.round(valor * f) / f;
  }

  function formatarAfinidade(valor) {
    return (valor > 0 ? '+' : '') + valor;
  }

  function corAfinidade(valor) {
    if (valor > 0) return '#2f8f83';
    if (valor < 0) return '#c9544a';
    return '#7a7466';
  }

  function valorColorido(valor) {
    return '<span style="color:' + corAfinidade(valor) + ';font-weight:700">' +
      esc(formatarAfinidade(valor)) + '</span>';
  }

  function nomesDaOrdem(cromossomo) {
    return cromossomo.map(function (id) { return DADOS.nome(id); }).join(' → ');
  }

  function chips(cromossomo, opcoes) {
    if (window.VIS && typeof VIS.chipsCromossomo === 'function') {
      return VIS.chipsCromossomo(cromossomo, opcoes || {});
    }
    return '<span class="vazio">Sem visualização</span>';
  }

  function indexDaEtapa(id) {
    for (var i = 0; i < ETAPAS.length; i++) {
      if (ETAPAS[i].id === id) return i;
    }
    return -1;
  }

  function etapaInfo(id) {
    var indice = indexDaEtapa(id);
    return indice >= 0 ? ETAPAS[indice] : ETAPAS[0];
  }

  function indiceMelhor() {
    if (!estado.populacao.length) return -1;
    var indice = 0;
    for (var i = 1; i < estado.populacao.length; i++) {
      if (estado.populacao[i].fitness > estado.populacao[indice].fitness) indice = i;
    }
    return indice;
  }

  function individuoAtual() {
    if (!estado.populacao.length) return null;
    return estado.populacao[indiceMelhor()];
  }

  function focoAtual() {
    if (!estado.populacao.length) return null;
    var indice = estado.foco;
    if (indice == null || indice < 0 || indice >= estado.populacao.length) indice = 0;
    return { indice: indice, individuo: estado.populacao[indice] };
  }

  function avisar(mensagem, tipo) {
    var el = refs.avisoEtapa || $('avisoEtapa');
    if (!el) return;
    el.textContent = mensagem;
    el.className = 'aviso' + (tipo === 'destaque' ? ' aviso--destaque' : '');
    if (timerAviso) clearTimeout(timerAviso);
    timerAviso = setTimeout(function () {
      el.textContent = '';
    }, 9000);
  }

  function definirTexto(id, texto) {
    var el = $(id);
    if (el) el.textContent = texto;
  }

  /* ----------------------------------------------------------
   * Configuração
   * ---------------------------------------------------------- */
  function lerInteiro(elemento, padrao, minimo, maximo) {
    if (!elemento) return padrao;
    var valor = parseInt(elemento.value, 10);
    if (isNaN(valor)) return padrao;
    return limitar(valor, minimo, maximo);
  }

  function sincronizarConfig() {
    var populacao = lerInteiro(refs.cfgPopulacao, CONFIG_PADRAO.tamanhoPopulacao, 6, 16);
    var geracoes = lerInteiro(refs.cfgGeracoes, CONFIG_PADRAO.geracoes, 1, 100);
    var mutacaoPct = lerInteiro(refs.cfgMutacao, 15, 0, 50);
    var velocidade = lerInteiro(refs.cfgVelocidade, CONFIG_PADRAO.velocidade, 1, 10);
    var semente = refs.cfgSemente ? parseInt(refs.cfgSemente.value, 10) : CONFIG_PADRAO.semente;
    if (isNaN(semente)) semente = CONFIG_PADRAO.semente;

    estado.cfg = {
      tamanhoPopulacao: populacao,
      taxaMutacao: mutacaoPct / 100,
      geracoes: geracoes,
      velocidade: velocidade,
      tamanhoTorneio: CONFIG_PADRAO.tamanhoTorneio,
      elitismo: CONFIG_PADRAO.elitismo,
      semente: semente
    };

    // Reflete os valores normalizados nos controles
    if (refs.cfgPopulacao) refs.cfgPopulacao.value = populacao;
    if (refs.cfgGeracoes) refs.cfgGeracoes.value = geracoes;
    if (refs.cfgSemente) refs.cfgSemente.value = semente;

    atualizarRotulosConfig();
  }

  function atualizarRotulosConfig() {
    if (refs.cfgMutacao) {
      var pct = lerInteiro(refs.cfgMutacao, 15, 0, 50);
      if (refs.cfgMutacaoValor) refs.cfgMutacaoValor.textContent = pct + '%';
    }
    if (refs.cfgVelocidade) {
      var nivel = lerInteiro(refs.cfgVelocidade, 5, 1, 10);
      if (refs.cfgVelocidadeValor) refs.cfgVelocidadeValor.textContent = ROTULOS_VELOCIDADE[nivel];
    }
  }

  function aplicarConfiguracao() {
    pararAuto();
    sincronizarConfig();
    reiniciar();
    avisar('Configuração aplicada: a simulação foi reiniciada.', 'destaque');
  }

  /* ----------------------------------------------------------
   * Inicialização / reinício
   * ---------------------------------------------------------- */
  function iniciar() {
    if (estado.iniciado) return;
    estado.iniciado = true;

    refs = {
      canvasMesa: $('canvasMesa'),
      canvasConvergencia: $('canvasConvergencia'),
      listaPopulacao: $('listaPopulacao'),
      populacaoContador: $('populacaoContador'),
      etapaNumero: $('etapaNumero'),
      etapaTitulo: $('etapaTitulo'),
      etapaDescricao: $('etapaDescricao'),
      detalhesEtapa: $('detalhesEtapa'),
      avisoEtapa: $('avisoEtapa'),
      melhorOrdem: $('melhorOrdem'),
      melhorFitness: $('melhorFitness'),
      btnAvancar: $('btnAvancar'),
      btnAuto: $('btnAuto'),
      btnReiniciar: $('btnReiniciar'),
      cfgPopulacao: $('cfgPopulacao'),
      cfgMutacao: $('cfgMutacao'),
      cfgMutacaoValor: $('cfgMutacaoValor'),
      cfgGeracoes: $('cfgGeracoes'),
      cfgVelocidade: $('cfgVelocidade'),
      cfgVelocidadeValor: $('cfgVelocidadeValor'),
      cfgSemente: $('cfgSemente')
    };

    sincronizarConfig();
    ligarEventos();
    calcularOtimo();

    // Em telas pequenas, começa com o painel de ajustes recolhido.
    if (window.matchMedia && window.matchMedia('(max-width: 760px)').matches) {
      var ajustes = document.querySelector('.ajustes');
      if (ajustes) ajustes.open = false;
    }

    reiniciar();
    gerarExemplosDocumentacao();
  }

  function ligarEventos() {
    var botoesPasso = document.querySelectorAll('.passo[data-etapa]');
    Array.prototype.forEach.call(botoesPasso, function (botao) {
      botao.addEventListener('click', function () {
        irPara(botao.getAttribute('data-etapa'));
      });
    });

    if (refs.btnAvancar) refs.btnAvancar.addEventListener('click', avancar);
    if (refs.btnAuto) refs.btnAuto.addEventListener('click', alternarAuto);
    if (refs.btnReiniciar) {
      refs.btnReiniciar.addEventListener('click', function () {
        pararAuto();
        reiniciar();
        avisar('Simulação reiniciada com a mesma configuração.', 'destaque');
      });
    }

    ['cfgPopulacao', 'cfgGeracoes', 'cfgSemente'].forEach(function (id) {
      var el = $(id);
      if (el) el.addEventListener('change', aplicarConfiguracao);
    });
    ['cfgMutacao', 'cfgVelocidade'].forEach(function (id) {
      var el = $(id);
      if (!el) return;
      el.addEventListener('input', atualizarRotulosConfig);
      el.addEventListener('change', aplicarConfiguracao);
    });

    window.addEventListener('resize', function () {
      if (timerResize) clearTimeout(timerResize);
      timerResize = setTimeout(function () {
        renderizarStepper();
        renderizarMesa();
        renderizarGrafico();
      }, 150);
    });
  }

  function calcularOtimo() {
    try {
      if (window.AG && typeof AG.otimoForcaBruta === 'function') {
        var resultado = AG.otimoForcaBruta(DADOS.afinidades);
        estado.otimo = resultado.fitness;
        estado.otimoInfo = resultado;
      }
    } catch (erro) {
      console.warn('Força bruta indisponível; usando o ótimo conhecido.', erro);
      estado.otimo = DADOS.otimo.fitness;
    }
  }

  function reiniciar() {
    pararAuto();
    estado.rng = AG.criarRng(estado.cfg.semente);
    estado.populacao = [];
    estado.geracao = 0;
    estado.etapa = 'cromossomo';
    estado.foco = 0;
    estado.historico = [];
    estado.melhorGlobal = null;
    estado.artefatos = { selecao: null, cruzamento: null, mutacao: null, substituicao: null };
    renderizarTudo();
  }

  /* ----------------------------------------------------------
   * Pipeline genético
   * ---------------------------------------------------------- */
  function criarPopulacaoInicial() {
    var n = DADOS.convidados.length;
    var populacao = AG.gerarPopulacao(
      estado.cfg.tamanhoPopulacao, n, DADOS.afinidades, estado.rng
    );

    estado.populacao = populacao;
    estado.geracao = 1;
    estado.historico = [];
    estado.melhorGlobal = null;
    estado.artefatos = { selecao: null, cruzamento: null, mutacao: null, substituicao: null };
    estado.foco = indiceMelhor();
    registrarHistorico();
  }

  function garantirPopulacao() {
    if (!estado.populacao.length) criarPopulacaoInicial();
    if (estado.foco < 0 || estado.foco >= estado.populacao.length) estado.foco = 0;
    return estado.populacao.length > 0;
  }

  function podeGerarNovaGeracao() {
    return estado.populacao.length > 0 && estado.geracao < estado.cfg.geracoes;
  }

  function garantirSelecao() {
    if (!garantirPopulacao()) return false;
    if (!podeGerarNovaGeracao()) return false;

    var atual = estado.artefatos.selecao;
    if (atual && atual.geracao === estado.geracao) return true;

    var resultado = AG.selecionar(
      estado.populacao, 4, estado.cfg.tamanhoTorneio, estado.rng
    );
    estado.artefatos.selecao = {
      geracao: estado.geracao,
      selecionados: resultado.selecionados,
      torneios: resultado.torneios
    };
    // Ao refazer a seleção, os artefatos seguintes ficam obsoletos
    estado.artefatos.cruzamento = null;
    estado.artefatos.mutacao = null;
    estado.artefatos.substituicao = null;
    return true;
  }

  function garantirCruzamento() {
    if (!garantirSelecao()) return false;

    var atual = estado.artefatos.cruzamento;
    if (atual && atual.geracao === estado.geracao) return true;

    var selecionados = estado.artefatos.selecao.selecionados;
    var pares = [];
    var filhos = [];

    for (var i = 0; i + 1 < selecionados.length; i += 2) {
      var pai1 = selecionados[i];
      var pai2 = selecionados[i + 1];
      var operacao = AG.cruzamentoOX(
        pai1.individuo.cromossomo, pai2.individuo.cromossomo, estado.rng
      );
      var par = {
        indice: pares.length + 1,
        indicePai1: pai1.indice,
        indicePai2: pai2.indice,
        pai1: operacao.pai1,
        pai2: operacao.pai2,
        cortes: operacao.cortes,
        filhos: operacao.filhos,
        preenchimento: operacao.preenchimento
      };
      pares.push(par);

      operacao.filhos.forEach(function (filho, posicao) {
        filhos.push({
          cromossomo: filho.cromossomo.slice(),
          fitness: filho.fitness,
          mapa: filho.mapa.slice(),
          mutado: false,
          par: par.indice,
          pai1: par.indicePai1,
          pai2: par.indicePai2,
          posicaoNoPar: posicao + 1
        });
      });
    }

    estado.artefatos.cruzamento = {
      geracao: estado.geracao,
      pares: pares,
      filhos: filhos
    };
    estado.artefatos.mutacao = null;
    estado.artefatos.substituicao = null;
    return true;
  }

  function garantirMutacao() {
    if (!garantirCruzamento()) return false;

    var atual = estado.artefatos.mutacao;
    if (atual && atual.geracao === estado.geracao) return true;

    var filhosBase = estado.artefatos.cruzamento.filhos;
    var filhos = filhosBase.map(function (filho) {
      return {
        cromossomo: filho.cromossomo.slice(),
        fitness: filho.fitness,
        mapa: filho.mapa.slice(),
        mutado: false,
        par: filho.par,
        pai1: filho.pai1,
        pai2: filho.pai2,
        posicaoNoPar: filho.posicaoNoPar
      };
    });
    var operacoes = [];

    function aplicarMutacao(indiceFilho, forcada) {
      var filho = filhos[indiceFilho];
      var antes = filho.cromossomo.slice();
      var mutacao = AG.mutacaoTroca(antes, estado.rng);
      var fitnessAntes = filho.fitness;
      var depois = mutacao.depois.slice();
      filho.cromossomo = depois;
      filho.fitness = AG.fitness(depois, DADOS.afinidades);
      filho.mutado = true;
      operacoes.push({
        indiceFilho: indiceFilho,
        par: filho.par,
        posicaoNoPar: filho.posicaoNoPar,
        antes: antes,
        depois: depois,
        posA: mutacao.posA,
        posB: mutacao.posB,
        fitnessAntes: fitnessAntes,
        fitnessDepois: filho.fitness,
        forcada: !!forcada
      });
    }

    filhos.forEach(function (filho, indice) {
      if (estado.rng() < estado.cfg.taxaMutacao) aplicarMutacao(indice, false);
    });

    // Garante ao menos uma mutação quando a taxa é maior que zero
    if (!operacoes.length && filhos.length && estado.cfg.taxaMutacao > 0) {
      var sorteado = Math.floor(estado.rng() * filhos.length);
      aplicarMutacao(sorteado, true);
    }

    estado.artefatos.mutacao = {
      geracao: estado.geracao,
      filhos: filhos,
      operacoes: operacoes,
      taxaEfetiva: filhos.length ? operacoes.length / filhos.length : 0
    };
    estado.artefatos.substituicao = null;
    return true;
  }

  function garantirSubstituicao(reutilizar) {
    var atual = estado.artefatos.substituicao;
    // Ao apenas exibir a etapa, reaproveita a última substituição aplicada.
    // No modo automático/laço, sempre cria uma nova geração.
    if (reutilizar && atual && atual.geracaoResultante === estado.geracao) return true;
    if (!podeGerarNovaGeracao()) return false;
    if (!garantirMutacao()) return false;

    var geracaoOrigem = estado.geracao;
    var resultado = AG.novaPopulacao({
      populacao: estado.populacao,
      filhos: estado.artefatos.mutacao.filhos,
      tamanho: estado.cfg.tamanhoPopulacao,
      elitismo: estado.cfg.elitismo,
      nConvidados: DADOS.convidados.length,
      afinidades: DADOS.afinidades,
      rng: estado.rng
    });

    estado.populacao = resultado.populacao;
    estado.geracao = geracaoOrigem + 1;
    estado.foco = 0;

    estado.artefatos.substituicao = {
      geracaoOrigem: geracaoOrigem,
      geracaoResultante: estado.geracao,
      elite: resultado.elite,
      filhos: resultado.filhos,
      remanescentes: resultado.remanescentes,
      imigrantes: resultado.imigrantes,
      eliminados: resultado.eliminados,
      resumo: resultado.resumo,
      taxaEfetiva: estado.artefatos.mutacao.taxaEfetiva,
      operacoesMutacao: estado.artefatos.mutacao.operacoes
    };
    estado.artefatos.selecao = null;
    estado.artefatos.cruzamento = null;
    estado.artefatos.mutacao = null;

    registrarHistorico();
    return true;
  }

  function registrarHistorico() {
    if (!estado.populacao.length) return;
    var fitness = estado.populacao.map(function (ind) { return ind.fitness; });
    var melhor = Math.max.apply(null, fitness);
    var pior = Math.min.apply(null, fitness);
    var mediaPop = media(fitness);

    var ultimo = estado.historico[estado.historico.length - 1];
    if (ultimo && ultimo.geracao === estado.geracao) {
      ultimo.melhor = melhor;
      ultimo.media = mediaPop;
      ultimo.pior = pior;
    } else {
      estado.historico.push({
        geracao: estado.geracao,
        melhor: melhor,
        media: mediaPop,
        pior: pior
      });
    }

    var melhorInd = estado.populacao[indiceMelhor()];
    if (!estado.melhorGlobal || melhorInd.fitness > estado.melhorGlobal.fitness) {
      estado.melhorGlobal = {
        cromossomo: melhorInd.cromossomo.slice(),
        fitness: melhorInd.fitness,
        geracao: estado.geracao
      };
    }
  }

  function completarSimulacao() {
    try {
      garantirPopulacao();
      var seguranca = 0;
      while (estado.geracao < estado.cfg.geracoes && seguranca < 500) {
        if (!garantirSubstituicao()) break;
        seguranca++;
      }
      return estado.geracao >= estado.cfg.geracoes || !!estado.melhorGlobal;
    } catch (erro) {
      console.error('Falha ao concluir a simulação:', erro);
      avisar('Não foi possível concluir a simulação. Veja o console.', 'destaque');
      return false;
    }
  }

  /* ----------------------------------------------------------
   * Navegação
   * ---------------------------------------------------------- */
  function navegar(etapa) {
    var indice = indexDaEtapa(etapa);
    if (indice < 0) return false;

    if (etapa === 'resultado') {
      completarSimulacao();
    } else if (etapa === 'populacao' || etapa === 'fitness') {
      garantirPopulacao();
    } else if (etapa === 'selecao' || etapa === 'cruzamento' || etapa === 'mutacao') {
      if (!podeGerarNovaGeracao()) {
        avisar('Limite de gerações atingido. Veja o resultado final, reinicie ou aumente o número de gerações.', 'destaque');
        etapa = 'resultado';
        completarSimulacao();
      } else {
        if (etapa === 'selecao') garantirSelecao();
        if (etapa === 'cruzamento') garantirCruzamento();
        if (etapa === 'mutacao') garantirMutacao();
      }
    } else if (etapa === 'substituicao') {
      if (!garantirSubstituicao(true)) {
        avisar('Limite de gerações atingido. Veja o resultado final ou reinicie a simulação.', 'destaque');
        etapa = 'resultado';
        completarSimulacao();
      }
    }

    estado.etapa = etapa;
    if (etapa === 'fitness') {
      if (estado.foco == null || estado.foco < 0 || estado.foco >= estado.populacao.length) {
        estado.foco = indiceMelhor();
      }
    }
    renderizarTudo();
    return true;
  }

  function irPara(etapa) {
    pararAuto();
    navegar(etapa);
  }

  function avancar() {
    pararAuto();
    var indice = indexDaEtapa(estado.etapa);
    if (indice < 0 || indice >= ETAPAS.length - 1) return;

    var proxima = ETAPAS[indice + 1].id;

    // Depois de criar a nova geração, o próximo passo é selecionar de novo
    if (estado.etapa === 'substituicao' && estado.geracao < estado.cfg.geracoes) {
      proxima = 'selecao';
    }

    if (['selecao', 'cruzamento', 'mutacao', 'substituicao'].indexOf(proxima) >= 0 &&
        estado.geracao >= estado.cfg.geracoes) {
      proxima = 'resultado';
    }

    navegar(proxima);
  }

  /* ----------------------------------------------------------
   * Modo automático
   * ---------------------------------------------------------- */
  function atrasoAuto() {
    var nivel = limitar(estado.cfg.velocidade, 1, 10);
    return ATRASOS[nivel];
  }

  function alternarAuto() {
    if (estado.auto) {
      pararAuto();
      avisar('Execução automática pausada.', 'destaque');
      return;
    }

    if (estado.geracao >= estado.cfg.geracoes && estado.etapa === 'resultado') {
      reiniciar();
    }

    estado.auto = true;
    atualizarBotoes();
    avisar('Execução automática iniciada.', 'destaque');

    if (!estado.populacao.length) {
      criarPopulacaoInicial();
      estado.etapa = 'populacao';
      renderizarTudo();
      agendarAuto();
      return;
    }

    agendarAuto();
  }

  function agendarAuto() {
    if (!estado.auto) return;
    if (estado.timerAuto) clearTimeout(estado.timerAuto);
    estado.timerAuto = setTimeout(tickAuto, atrasoAuto());
  }

  function tickAuto() {
    if (!estado.auto) return;

    try {
      if (!estado.populacao.length) criarPopulacaoInicial();
      if (estado.geracao >= estado.cfg.geracoes) {
        finalizarAuto();
        return;
      }

      if (!garantirSubstituicao()) {
        finalizarAuto();
        return;
      }

      estado.etapa = 'substituicao';
      renderizarTudo();
      agendarAuto();
    } catch (erro) {
      console.error('Erro no modo automático:', erro);
      pararAuto();
      avisar('Ocorreu um erro na execução automática. Veja o console.', 'destaque');
    }
  }

  function finalizarAuto() {
    pararAuto();
    navegar('resultado');
  }

  function pararAuto() {
    if (estado.timerAuto) {
      clearTimeout(estado.timerAuto);
      estado.timerAuto = null;
    }
    estado.auto = false;
    atualizarBotoes();
  }

  /* ----------------------------------------------------------
   * Renderização geral
   * ---------------------------------------------------------- */
  function renderizarTudo() {
    renderizarHerois();
    renderizarStepper();
    renderizarPainel();
    renderizarMesa();
    renderizarPopulacao();
    renderizarGrafico();
    renderizarEstatisticas();
    renderizarMelhorCartao();
    atualizarBotoes();
  }

  function renderizarHerois() {
    var melhor = estado.melhorGlobal ? estado.melhorGlobal.fitness : null;
    var status;

    if (estado.auto) {
      status = 'Execução automática em andamento — geração ' + estado.geracao + '.';
    } else if (estado.etapa === 'resultado' && melhor != null) {
      status = 'Simulação concluída: melhor afinidade ' + melhor + '.';
    } else if (estado.geracao > 0) {
      status = 'Geração ' + estado.geracao + ' de ' + estado.cfg.geracoes +
        ' — etapa: ' + etapaInfo(estado.etapa).titulo + '.';
    } else {
      status = 'Pronto para começar: clique em “Próxima etapa”.';
    }

    definirTexto('heroMelhor', melhor == null ? '—' : String(melhor));
    definirTexto('heroGeracao', estado.geracao + '/' + estado.cfg.geracoes);
    definirTexto('heroOtimo', String(estado.otimo));
    definirTexto('heroPopulacao', String(estado.populacao.length || estado.cfg.tamanhoPopulacao));
    definirTexto('heroStatus', status);
  }

  function renderizarStepper() {
    var atual = indexDaEtapa(estado.etapa);
    var botoes = document.querySelectorAll('.passo[data-etapa]');
    var botaoAtivo = null;
    Array.prototype.forEach.call(botoes, function (botao) {
      var indice = indexDaEtapa(botao.getAttribute('data-etapa'));
      botao.classList.toggle('passo--ativo', indice === atual);
      botao.classList.toggle('passo--concluido', indice < atual);
      if (indice === atual) {
        botao.setAttribute('aria-current', 'step');
        botaoAtivo = botao;
      } else {
        botao.removeAttribute('aria-current');
      }
    });

    // Em telas estreitas a trilha rola; mantém o passo ativo visível.
    if (botaoAtivo) {
      var trilha = botaoAtivo.parentNode && botaoAtivo.parentNode.parentNode;
      var larguraTrilha = trilha ? trilha.clientWidth : 0;
      var chaveCentralizacao = estado.etapa + '|' + larguraTrilha + '|' + estado.cfg.tamanhoPopulacao;
      if (chaveCentralizacao !== estado.ultimaEtapaCentralizada) {
        estado.ultimaEtapaCentralizada = chaveCentralizacao;
        centralizarPasso(botaoAtivo);
      }
    }
  }

  function centralizarPasso(botao) {
    var trilha = botao.parentNode && botao.parentNode.parentNode;
    if (!trilha || typeof trilha.scrollTo !== 'function') return;
    if (trilha.scrollWidth <= trilha.clientWidth + 2) return;
    var rb = botao.getBoundingClientRect();
    var rt = trilha.getBoundingClientRect();
    var alvo = trilha.scrollLeft + (rb.left - rt.left) -
      (trilha.clientWidth - rb.width) / 2;
    var suave = !window.matchMedia ||
      !window.matchMedia('(prefers-reduced-motion: reduce)').matches;
    try {
      trilha.scrollTo({ left: Math.max(0, alvo), behavior: suave ? 'smooth' : 'auto' });
    } catch (erro) {
      trilha.scrollLeft = Math.max(0, alvo);
    }
  }

  function renderizarPainel() {
    var info = etapaInfo(estado.etapa);
    definirTexto('etapaNumero', String(indexDaEtapa(estado.etapa) + 1));
    definirTexto('etapaTitulo', info.titulo);
    definirTexto('etapaDescricao', info.descricao);

    if (refs.detalhesEtapa) {
      try {
        refs.detalhesEtapa.innerHTML = construirDetalhes();
      } catch (erro) {
        console.error('Erro ao montar os detalhes da etapa:', erro);
        refs.detalhesEtapa.innerHTML = '<p class="vazio">Não foi possível montar os detalhes desta etapa.</p>';
      }
    }
  }

  function construirDetalhes() {
    switch (estado.etapa) {
      case 'cromossomo': return detalhesCromossomo();
      case 'populacao': return detalhesPopulacao();
      case 'fitness': return detalhesFitness();
      case 'selecao': return detalhesSelecao();
      case 'cruzamento': return detalhesCruzamento();
      case 'mutacao': return detalhesMutacao();
      case 'substituicao': return detalhesSubstituicao();
      case 'resultado': return detalhesResultado();
      default: return '';
    }
  }

  /* ----------------------------------------------------------
   * Mesa (canvas)
   * ---------------------------------------------------------- */
  function opcoesMesaBase(ordem, extra) {
    var opcoes = {
      ordem: ordem,
      afinidades: DADOS.afinidades,
      mostrarValores: true,
      titulo: '',
      subtitulo: '',
      destaqueAssentos: [],
      destaqueArestas: [],
      assentoFoco: null
    };
    Object.keys(extra || {}).forEach(function (chave) {
      opcoes[chave] = extra[chave];
    });
    return opcoes;
  }

  function ordemDoMelhor() {
    if (estado.melhorGlobal) return estado.melhorGlobal.cromossomo;
    var melhor = individuoAtual();
    return melhor ? melhor.cromossomo : CROMOSSOMO_EXEMPLO;
  }

  function renderizarMesa() {
    if (!refs.canvasMesa || !window.VIS) return;
    var opcoes;
    var avaliacao;

    switch (estado.etapa) {
      case 'cromossomo':
        opcoes = opcoesMesaBase(CROMOSSOMO_EXEMPLO, {
          mostrarValores: false,
          titulo: '8 assentos',
          subtitulo: 'mesa circular'
        });
        break;

      case 'populacao':
        var melhorPop = individuoAtual();
        opcoes = opcoesMesaBase(melhorPop ? melhorPop.cromossomo : CROMOSSOMO_EXEMPLO, {
          titulo: melhorPop ? 'Melhor da população' : 'População inicial',
          subtitulo: 'geração ' + estado.geracao
        });
        break;

      case 'fitness':
        var foco = focoAtual();
        opcoes = opcoesMesaBase(foco ? foco.individuo.cromossomo : CROMOSSOMO_EXEMPLO, {
          titulo: foco ? 'Afinidade ' + foco.individuo.fitness : '',
          subtitulo: foco ? 'indivíduo em foco' : '',
          assentoFoco: null
        });
        break;

      case 'selecao':
        opcoes = opcoesMesaBase(ordemDoMelhor(), {
          titulo: 'Melhor da geração',
          subtitulo: 'geração ' + estado.geracao
        });
        break;

      case 'cruzamento':
        var primeiroFilho = estado.artefatos.cruzamento &&
          estado.artefatos.cruzamento.filhos[0];
        opcoes = opcoesMesaBase(
          primeiroFilho ? primeiroFilho.cromossomo : CROMOSSOMO_EXEMPLO,
          {
            titulo: primeiroFilho ? 'Filho 1' : 'Cruzamento',
            subtitulo: primeiroFilho ? 'novo arranjo' : ''
          }
        );
        break;

      case 'mutacao':
        var mutacao = estado.artefatos.mutacao;
        var filhoMutado = null;
        var operacao = null;
        if (mutacao) {
          operacao = mutacao.operacoes[0] || null;
          if (operacao) {
            filhoMutado = mutacao.filhos[operacao.indiceFilho];
          } else {
            filhoMutado = mutacao.filhos[0] || null;
          }
        }
        opcoes = opcoesMesaBase(
          filhoMutado ? filhoMutado.cromossomo : CROMOSSOMO_EXEMPLO,
          {
            titulo: filhoMutado ? 'Filho após mutação' : 'Mutação',
            subtitulo: operacao
              ? 'trocou as posições ' + (operacao.posA + 1) + ' e ' + (operacao.posB + 1)
              : '',
            destaqueAssentos: operacao ? [operacao.posA, operacao.posB] : [],
            destaqueArestas: operacao ? arestasVizinhas(operacao.posA, operacao.posB) : []
          }
        );
        break;

      case 'substituicao':
        var melhorNova = individuoAtual();
        opcoes = opcoesMesaBase(melhorNova ? melhorNova.cromossomo : ordemDoMelhor(), {
          titulo: melhorNova ? 'Melhor da nova geração' : 'Nova geração',
          subtitulo: 'geração ' + estado.geracao
        });
        break;

      case 'resultado':
        opcoes = opcoesMesaBase(ordemDoMelhor(), {
          titulo: estado.melhorGlobal
            ? 'Afinidade ' + estado.melhorGlobal.fitness
            : 'Resultado',
          subtitulo: estado.melhorGlobal
            ? 'ótimo global: ' + estado.otimo
            : ''
        });
        break;

      default:
        opcoes = opcoesMesaBase(CROMOSSOMO_EXEMPLO, {});
    }

    avaliacao = AG.avaliar(opcoes.ordem, DADOS.afinidades);
    var rotulo = 'Mesa com ' + nomesDaOrdem(opcoes.ordem) +
      '. Afinidade total: ' + avaliacao.total + '.';
    refs.canvasMesa.setAttribute('aria-label', rotulo);

    try {
      VIS.desenharMesa(refs.canvasMesa, opcoes);
    } catch (erro) {
      console.error('Erro ao desenhar a mesa:', erro);
    }
  }

  function arestasVizinhas(posA, posB) {
    var n = DADOS.convidados.length;
    return [
      (posA - 1 + n) % n,
      posA % n,
      (posB - 1 + n) % n,
      posB % n
    ].filter(function (v, i, arr) { return arr.indexOf(v) === i; });
  }

  /* ----------------------------------------------------------
   * População (lista)
   * ---------------------------------------------------------- */
  function statusDaPopulacao() {
    var status = {};
    if (!estado.populacao.length) return status;

    if (estado.etapa === 'selecao' || estado.etapa === 'cruzamento' || estado.etapa === 'mutacao') {
      var selecao = estado.artefatos.selecao;
      if (selecao) {
        selecao.selecionados.forEach(function (item) {
          status[item.indice] = 'pai';
        });
      }
    }

    if (estado.etapa === 'fitness') {
      status[estado.foco] = 'foco';
    }

    if (estado.etapa === 'substituicao' || estado.etapa === 'resultado') {
      estado.populacao.forEach(function (ind, i) {
        if (ind.origem === 'elite') status[i] = 'elite';
        else if (ind.origem === 'filho') status[i] = ind.mutado ? 'mutado' : 'filho';
        else if (ind.origem === 'remanescente') status[i] = 'remanescente';
        else if (ind.origem === 'imigrante') status[i] = 'filho';
      });
    }

    return status;
  }

  function renderizarPopulacao() {
    if (!refs.listaPopulacao) return;

    if (!estado.populacao.length) {
      refs.listaPopulacao.innerHTML = '<p class="vazio">A população será criada na etapa 2.</p>';
      definirTexto('populacaoContador', 'aguardando');
      return;
    }

    var permiteClique = estado.etapa === 'populacao' || estado.etapa === 'fitness';
    var aoSelecionar = permiteClique ? function (indice) {
      estado.foco = indice;
      if (estado.etapa === 'populacao') {
        navegar('fitness');
      } else {
        renderizarTudo();
      }
    } : null;

    try {
      VIS.renderizarPopulacao(refs.listaPopulacao, estado.populacao, {
        statusPorIndice: statusDaPopulacao(),
        melhorIndice: indiceMelhor(),
        aoSelecionar: aoSelecionar
      });
    } catch (erro) {
      console.error('Erro ao desenhar a população:', erro);
      refs.listaPopulacao.innerHTML = '<p class="vazio">Não foi possível exibir a população.</p>';
    }

    definirTexto('populacaoContador',
      estado.populacao.length + ' indivíduos · geração ' + estado.geracao);
  }

  /* ----------------------------------------------------------
   * Gráfico e estatísticas
   * ---------------------------------------------------------- */
  function renderizarGrafico() {
    if (!refs.canvasConvergencia || !window.VIS) return;
    try {
      VIS.desenharConvergencia(refs.canvasConvergencia, {
        historico: estado.historico,
        geracaoAtual: estado.geracao,
        otimo: estado.otimo
      });
      var ultimo = estado.historico[estado.historico.length - 1];
      refs.canvasConvergencia.setAttribute('aria-label',
        'Gráfico de convergência: melhor fitness ' +
        (ultimo ? ultimo.melhor : '—') + ' e média ' +
        (ultimo ? arredondar(ultimo.media, 1) : '—') + '.');
    } catch (erro) {
      console.error('Erro ao desenhar o gráfico:', erro);
    }
  }

  function renderizarEstatisticas() {
    var ultimo = estado.historico[estado.historico.length - 1];
    definirTexto('statGeracao', String(estado.geracao));
    definirTexto('statMelhor', estado.melhorGlobal ? String(estado.melhorGlobal.fitness) : '—');
    definirTexto('statMedia', ultimo ? arredondar(ultimo.media, 1).toFixed(1) : '—');
    definirTexto('statOtimo', String(estado.otimo));
  }

  function renderizarMelhorCartao() {
    if (!estado.melhorGlobal) {
      definirTexto('melhorOrdem', 'Aguardando a primeira geração…');
      definirTexto('melhorFitness', '—');
      return;
    }
    definirTexto('melhorOrdem', nomesDaOrdem(estado.melhorGlobal.cromossomo) +
      ' (e volta para ' + DADOS.nome(estado.melhorGlobal.cromossomo[0]) + ')');
    definirTexto('melhorFitness', String(estado.melhorGlobal.fitness));
  }

  function definirTextoBotao(botao, texto) {
    if (!botao) return;
    var alvo = botao.querySelector('.botao__texto');
    if (alvo) {
      alvo.textContent = texto;
    } else {
      botao.textContent = texto;
    }
  }

  function atualizarBotoes() {
    if (refs.btnAvancar) {
      var fim = estado.etapa === 'resultado';
      refs.btnAvancar.disabled = fim;
      definirTextoBotao(refs.btnAvancar, fim ? 'Fim da simulação' : 'Próxima etapa');
    }
    if (refs.btnAuto) {
      var repetir = !estado.auto && estado.etapa === 'resultado' &&
        estado.geracao >= estado.cfg.geracoes;
      definirTextoBotao(refs.btnAuto, estado.auto ? 'Pausar'
        : (repetir ? 'Executar novamente' : 'Executar automático'));
      refs.btnAuto.classList.toggle('btn--ativo', estado.auto);
      refs.btnAuto.setAttribute('aria-pressed', estado.auto ? 'true' : 'false');
    }
  }

  /* ----------------------------------------------------------
   * Detalhes — etapa 1
   * ---------------------------------------------------------- */
  function detalhesCromossomo() {
    var ordem = CROMOSSOMO_EXEMPLO;
    var n = DADOS.convidados.length;

    var linhas = ordem.map(function (id, posicao) {
      var proximo = ordem[(posicao + 1) % n];
      return '<tr>' +
        '<td>' + (posicao + 1) + 'º</td>' +
        '<td>' + esc(DADOS.nome(id)) + '</td>' +
        '<td>' + esc(DADOS.nome(proximo)) + '</td>' +
        '</tr>';
    }).join('');

    return '' +
      '<div class="detalhe-secao">' +
        '<p>Cada <strong>gene</strong> é um convidado e cada <strong>posição</strong> é um assento. ' +
        'Trocar dois genes de lugar produz outro indivíduo.</p>' +
        chips(ordem, { rotulo: 'Cromossomo de exemplo' }) +
        '<p class="aviso">A mesa é circular: o convidado do 8º assento é vizinho do 1º. ' +
        'Por isso a aresta de fechamento também entra no cálculo do fitness.</p>' +
      '</div>' +
      '<div class="detalhe-secao">' +
        '<h3 class="detalhe-titulo">Leitura assento a assento</h3>' +
        '<table class="tabela tabela--compacta">' +
          '<thead><tr><th>Assento</th><th>Convidado</th><th>Vizinho à direita</th></tr></thead>' +
          '<tbody>' + linhas + '</tbody>' +
        '</table>' +
      '</div>' +
      '<div class="duas-colunas">' +
        '<div class="metrica"><span class="metrica__valor">8!</span>' +
          '<span class="metrica__rotulo">permutações (40.320)</span></div>' +
        '<div class="metrica"><span class="metrica__valor">7!</span>' +
          '<span class="metrica__rotulo">arranjos circulares (5.040)</span></div>' +
      '</div>' +
      '<p>Duas ordens que diferem apenas por uma rotação descrevem a mesma mesa. ' +
      'Fixando um convidado no primeiro assento, restam 7! = 5.040 arranjos para avaliar.</p>';
  }

  /* ----------------------------------------------------------
   * Detalhes — etapa 2
   * ---------------------------------------------------------- */
  function detalhesPopulacao() {
    if (!estado.populacao.length) {
      return '<p class="vazio">A população ainda não foi criada.</p>';
    }

    var fitness = estado.populacao.map(function (ind) { return ind.fitness; });
    var unicos = {};
    estado.populacao.forEach(function (ind) {
      unicos[ind.cromossomo.join('-')] = true;
    });

    return '' +
      '<p>A população inicial foi gerada por embaralhamentos sucessivos. ' +
      'Cada linha é um arranjo completo dos 8 convidados.</p>' +
      '<div class="duas-colunas">' +
        '<div class="metrica"><span class="metrica__valor">' + estado.populacao.length + '</span>' +
          '<span class="metrica__rotulo">indivíduos</span></div>' +
        '<div class="metrica"><span class="metrica__valor">' + Object.keys(unicos).length + '</span>' +
          '<span class="metrica__rotulo">arranjos distintos</span></div>' +
        '<div class="metrica"><span class="metrica__valor">' + Math.max.apply(null, fitness) + '</span>' +
          '<span class="metrica__rotulo">melhor fitness</span></div>' +
        '<div class="metrica"><span class="metrica__valor">' + arredondar(media(fitness), 1) + '</span>' +
          '<span class="metrica__rotulo">fitness médio</span></div>' +
      '</div>' +
      '<p class="aviso">A lista segue a ordem em que os indivíduos foram gerados; o melhor aparece destacado. ' +
      (estado.etapa === 'populacao' || estado.etapa === 'fitness'
        ? 'Clique em um indivíduo para inspecionar o cálculo do fitness dele.'
        : '') + '</p>' +
      '<p>' + (estado.geracao === 1
        ? 'Nesta primeira geração a diversidade é alta: os arranjos são aleatórios e ainda não foram pressionados pela seleção.'
        : 'A população atual já passou por seleção, cruzamento e mutação; por isso os fitness tendem a ser mais altos e mais próximos entre si.') +
      '</p>';
  }

  /* ----------------------------------------------------------
   * Detalhes — etapa 3
   * ---------------------------------------------------------- */
  function detalhesFitness() {
    var foco = focoAtual();
    if (!foco || !estado.populacao.length) {
      return '<p class="vazio">Gere a população para calcular o fitness.</p>';
    }

    var ind = foco.individuo;
    var avaliacao = AG.avaliar(ind.cromossomo, DADOS.afinidades);
    var n = DADOS.convidados.length;
    var positivas = 0;
    var negativas = 0;
    var neutras = 0;

    var linhas = avaliacao.pares.map(function (par) {
      if (par.valor > 0) positivas++;
      else if (par.valor < 0) negativas++;
      else neutras++;

      var fecha = par.indice === n - 1 ? ' <span class="selo">fecha o círculo</span>' : '';
      return '<tr>' +
        '<td>' + (par.indice + 1) + '→' + ((par.indice + 1) % n + 1) + '</td>' +
        '<td>' + esc(DADOS.nome(par.a)) + ' × ' + esc(DADOS.nome(par.b)) + fecha + '</td>' +
        '<td>' + valorColorido(par.valor) + '</td>' +
        '</tr>';
    }).join('');

    return '' +
      '<p>Para cada uma das 8 arestas da mesa somamos a afinidade entre os dois vizinhos. ' +
      'A aresta 8→1 fecha o círculo.</p>' +
      '<div class="fitness-total">' + avaliacao.total + '</div>' +
      '<p><strong>fitness</strong> = ' + avaliacao.pares.map(function (par) {
        return formatarAfinidade(par.valor);
      }).join(' + ') + ' = ' + avaliacao.total + '</p>' +
      chips(ind.cromossomo, { rotulo: 'Indivíduo em foco', destaque: [] }) +
      '<table class="tabela tabela--compacta">' +
        '<thead><tr><th>Aresta</th><th>Vizinhos</th><th>Afinidade</th></tr></thead>' +
        '<tbody>' + linhas + '</tbody>' +
        '<tfoot><tr><th colspan="2">Total</th><th>' + valorColorido(avaliacao.total) + '</th></tr></tfoot>' +
      '</table>' +
      '<p>' + positivas + ' arestas positivas, ' + negativas + ' negativas e ' +
      neutras + ' neutras. <strong>Maior é melhor.</strong></p>' +
      '<p class="aviso">Valores negativos são permitidos: por isso a seleção por torneio é mais ' +
      'adequada do que uma roleta proporcional simples, que exigiria deslocar o fitness.</p>';
  }

  /* ----------------------------------------------------------
   * Detalhes — etapa 4
   * ---------------------------------------------------------- */
  function detalhesSelecao() {
    var selecao = estado.artefatos.selecao;
    if (!selecao) {
      return '<p class="vazio">A seleção ainda não foi realizada.</p>';
    }

    var torneios = selecao.torneios.map(function (torneio, indice) {
      var participantes = torneio.participantes.map(function (p) {
        return '<span class="torneio__participante">#' + (p.indice + 1) +
          ' <small>(f=' + p.fitness + ')</small></span>';
      }).join(' ');

      return '<div class="torneio">' +
        '<span class="torneio__rotulo">Torneio ' + (indice + 1) + '</span>' +
        '<span class="torneio__participantes">' + participantes + '</span>' +
        '<span class="seta">→</span>' +
        '<span class="torneio__vencedor selo selo--pai">vencedor #' +
          (torneio.vencedor.indice + 1) + ' (f=' + torneio.vencedor.fitness + ')</span>' +
        '</div>';
    }).join('');

    var pais = selecao.selecionados.map(function (item, indice) {
      return '<tr>' +
        '<td>Pai ' + (indice + 1) + ' · #' + (item.indice + 1) + '</td>' +
        '<td>' + chips(item.individuo.cromossomo, { compacto: true }) + '</td>' +
        '<td>' + item.individuo.fitness + '</td>' +
        '</tr>';
    }).join('');

    return '' +
      '<p>Método escolhido: <strong>torneio com k = ' + estado.cfg.tamanhoTorneio +
      '</strong>. Em cada rodada sorteamos ' + estado.cfg.tamanhoTorneio +
      ' indivíduos diferentes e o de maior fitness vence. Repetimos até ter ' +
      selecao.selecionados.length + ' pais distintos.</p>' +
      '<div class="lista-torneios">' + torneios + '</div>' +
      (selecao.torneios.length > selecao.selecionados.length
        ? '<p class="aviso">Alguns torneios foram repetidos porque o vencedor já havia sido escolhido. ' +
          'Isso mantém os pais distintos e a diversidade do cruzamento.</p>'
        : '') +
      '<h3 class="detalhe-titulo">Pais escolhidos</h3>' +
      '<table class="tabela tabela--compacta">' +
        '<thead><tr><th>Pai</th><th>Cromossomo</th><th>Fitness</th></tr></thead>' +
        '<tbody>' + pais + '</tbody>' +
      '</table>' +
      '<p class="aviso">Por que não roleta? O fitness pode ser negativo. O torneio compara ' +
      'indivíduos diretamente, sem precisar transformar valores negativos em probabilidades.</p>';
  }

  /* ----------------------------------------------------------
   * Detalhes — etapa 5
   * ---------------------------------------------------------- */
  function detalhesCruzamento() {
    var cruzamento = estado.artefatos.cruzamento;
    if (!cruzamento) {
      return '<p class="vazio">O cruzamento ainda não foi realizado.</p>';
    }

    var blocos = cruzamento.pares.map(function (par) {
      var inicio = par.cortes[0];
      var fim = par.cortes[1];
      var posicoes = [];
      for (var i = inicio; i <= fim; i++) posicoes.push(i);

      var filho1 = par.filhos[0];
      var filho2 = par.filhos[1];
      var ordemPai2 = par.preenchimento.filho1.ordemPai2
        .map(function (id) { return DADOS.nome(id); }).join(', ');
      var ordemPai1 = par.preenchimento.filho2.ordemPai1
        .map(function (id) { return DADOS.nome(id); }).join(', ');

      return '<div class="detalhe-secao">' +
        '<h3 class="detalhe-titulo">Par ' + par.indice + ' — Pai #' +
          (par.indicePai1 + 1) + ' × Pai #' + (par.indicePai2 + 1) + '</h3>' +
        '<p><strong>Pai 1</strong> (#' + (par.indicePai1 + 1) + '):</p>' +
        chips(par.pai1, { destaque: posicoes }) +
        '<p><strong>Pai 2</strong> (#' + (par.indicePai2 + 1) + '):</p>' +
        chips(par.pai2, { destaque: posicoes }) +
        '<p class="seta">↓ Order Crossover — cortes entre as posições ' +
          (inicio + 1) + ' e ' + (fim + 1) + ' (trecho destacado)</p>' +
        '<p><strong>Filho 1:</strong> trecho do Pai 1 + restante na ordem do Pai 2</p>' +
        chips(filho1.cromossomo, { origens: filho1.mapa }) +
        '<p><strong>Filho 2:</strong> trecho do Pai 2 + restante na ordem do Pai 1</p>' +
        chips(filho2.cromossomo, { origens: filho2.mapa }) +
        '<p class="aviso">Preenchimento do Filho 1 com os genes ainda não usados do Pai 2, ' +
          'na ordem em que aparecem: ' + esc(ordemPai2) + '.<br>' +
          'Preenchimento do Filho 2 com os genes do Pai 1: ' + esc(ordemPai1) + '.</p>' +
        '</div>';
    }).join('');

    return '' +
      '<p>O <strong>Order Crossover (OX)</strong> preserva a permutação: cada convidado aparece ' +
      'exatamente uma vez nos filhos. O trecho entre os dois cortes é copiado de um pai; ' +
      'as posições restantes são preenchidas com os genes do outro pai, na ordem em que surgem.</p>' +
      blocos +
      '<p class="aviso">Nos chips dos filhos, a cor indica a origem: ' +
      '<span class="gene gene--P1"><span class="gene__nome">P1</span></span> veio do Pai 1 e ' +
      '<span class="gene gene--P2"><span class="gene__nome">P2</span></span> do Pai 2.</p>';
  }

  /* ----------------------------------------------------------
   * Detalhes — etapa 6
   * ---------------------------------------------------------- */
  function detalhesMutacao() {
    var mutacao = estado.artefatos.mutacao;
    if (!mutacao) {
      return '<p class="vazio">A mutação ainda não foi aplicada.</p>';
    }

    var operacoes = mutacao.operacoes.map(function (op, indice) {
      var delta = op.fitnessDepois - op.fitnessAntes;
      return '<div class="detalhe-secao">' +
        '<h3 class="detalhe-titulo">Filho ' + (op.indiceFilho + 1) +
          ' (par ' + op.par + ') — mutação ' + (indice + 1) + '</h3>' +
        '<p><strong>Antes:</strong></p>' +
        chips(op.antes, { destaque: [op.posA, op.posB] }) +
        '<p><strong>Depois:</strong></p>' +
        chips(op.depois, { destaque: [op.posA, op.posB] }) +
        '<p>Trocou <strong>' + esc(DADOS.nome(op.antes[op.posA])) + '</strong> (posição ' +
          (op.posA + 1) + ') com <strong>' + esc(DADOS.nome(op.antes[op.posB])) +
          '</strong> (posição ' + (op.posB + 1) + ').</p>' +
        '<p>Fitness: ' + op.fitnessAntes + ' → <strong>' + op.fitnessDepois +
          '</strong> (' + (delta >= 0 ? '+' : '') + delta + ')</p>' +
        (op.forcada
          ? '<p class="aviso">Nenhum filho foi sorteado pela taxa configurada; ' +
            'esta mutação foi forçada para manter a diversidade.</p>'
          : '') +
        '</div>';
    }).join('');

    return '' +
      '<p>Taxa configurada: <strong>' + arredondar(estado.cfg.taxaMutacao * 100, 0) +
      '% por filho</strong>. Mutaram ' + mutacao.operacoes.length + ' de ' +
      mutacao.filhos.length + ' filhos (taxa efetiva de ' +
      arredondar(mutacao.taxaEfetiva * 100, 1) + '%).</p>' +
      (operacoes || '<p class="vazio">Nenhum filho foi mutado nesta geração.</p>') +
      '<p class="aviso">A troca de posições mantém a permutação válida. Ela introduz diversidade ' +
      'para o algoritmo não ficar preso em um arranjo apenas razoável.</p>';
  }

  /* ----------------------------------------------------------
   * Detalhes — etapa 7
   * ---------------------------------------------------------- */
  function detalhesSubstituicao() {
    var sub = estado.artefatos.substituicao;
    if (!sub) {
      return '<p class="vazio">A nova geração ainda não foi formada.</p>';
    }

    var contagem = { elite: 0, filho: 0, remanescente: 0, imigrante: 0 };
    estado.populacao.forEach(function (ind) {
      if (contagem[ind.origem] != null) contagem[ind.origem]++;
    });

    var eliminados = sub.eliminados.map(function (ind) {
      return '<tr>' +
        '<td>' + chips(ind.cromossomo, { compacto: true }) + '</td>' +
        '<td>' + ind.fitness + '</td>' +
        '</tr>';
    }).join('');

    return '' +
      '<p>A população da geração ' + sub.geracaoOrigem + ' foi substituída. ' +
      'A geração ' + sub.geracaoResultante + ' combina elitismo, filhos e remanescentes.</p>' +
      '<div class="duas-colunas">' +
        '<div class="metrica"><span class="metrica__valor">' + sub.resumo.melhor + '</span>' +
          '<span class="metrica__rotulo">melhor fitness</span></div>' +
        '<div class="metrica"><span class="metrica__valor">' + arredondar(sub.resumo.media, 1) + '</span>' +
          '<span class="metrica__rotulo">média</span></div>' +
        '<div class="metrica"><span class="metrica__valor">' + sub.resumo.pior + '</span>' +
          '<span class="metrica__rotulo">pior fitness</span></div>' +
        '<div class="metrica"><span class="metrica__valor">' + estado.geracao + '</span>' +
          '<span class="metrica__rotulo">geração atual</span></div>' +
      '</div>' +
      '<table class="tabela tabela--compacta">' +
        '<thead><tr><th>Origem</th><th>Quantidade</th></tr></thead>' +
        '<tbody>' +
          '<tr><td><span class="selo selo--elite">Elite</span></td><td>' + contagem.elite + '</td></tr>' +
          '<tr><td><span class="selo selo--filho">Filhos</span></td><td>' + contagem.filho + '</td></tr>' +
          '<tr><td><span class="selo selo--remanescente">Remanescentes</span></td><td>' +
            contagem.remanescente + '</td></tr>' +
          (contagem.imigrante
            ? '<tr><td><span class="selo">Imigrantes</span></td><td>' + contagem.imigrante + '</td></tr>'
            : '') +
        '</tbody>' +
      '</table>' +
      '<p class="aviso">Elitismo: os ' + estado.cfg.elitismo + ' melhores da geração anterior são ' +
      'copiados sem alteração. Assim, o melhor fitness nunca piora de uma geração para a outra.</p>' +
      '<h3 class="detalhe-titulo">Quem saiu</h3>' +
      (eliminados
        ? '<table class="tabela tabela--compacta tabela--eliminados">' +
            '<thead><tr><th>Cromossomo eliminado</th><th>Fitness</th></tr></thead>' +
            '<tbody>' + eliminados + '</tbody></table>'
        : '<p class="vazio">Nenhum indivíduo foi eliminado.</p>') +
      '<p>Os indivíduos eliminados são os que não couberam no novo conjunto. ' +
      'Note que um filho pode entrar mesmo com fitness menor: ele traz diversidade para as próximas gerações.</p>';
  }

  /* ----------------------------------------------------------
   * Detalhes — etapa 8
   * ---------------------------------------------------------- */
  function detalhesResultado() {
    var melhor = estado.melhorGlobal;
    if (!melhor) {
      return '<p class="vazio">Ainda não há resultado. Execute a simulação.</p>';
    }

    var ultimo = estado.historico[estado.historico.length - 1];
    var primeiro = estado.historico[0];
    var pct = estado.otimo > 0 ? (melhor.fitness / estado.otimo) * 100 : 0;
    var diferenca = estado.otimo - melhor.fitness;
    var comentario;
    var otimoIgual = diferenca <= 0;

    if (otimoIgual) {
      comentario = 'O algoritmo encontrou o ótimo global (' + estado.otimo +
        ') na geração ' + melhor.geracao + '. O elitismo preservou a melhor solução, ' +
        'o torneio aplicou pressão moderada e o OX manteve arranjos válidos; a mutação ' +
        'garantiu que a busca não ficasse presa em um ótimo local.';
    } else if (diferenca <= 2) {
      comentario = 'O melhor arranjo chegou a ' + melhor.fitness + ', a apenas ' +
        diferenca + ' ponto(s) do ótimo global (' + estado.otimo + '). A convergência foi ' +
        'boa; aumentar o número de gerações ou ajustar a taxa de mutação pode fechar a diferença.';
    } else {
      comentario = 'O melhor arranjo chegou a ' + melhor.fitness + ', ' + diferenca +
        ' pontos abaixo do ótimo global (' + estado.otimo + '). A população pode ter perdido ' +
        'diversidade cedo; experimente mais gerações, outra semente ou uma taxa de mutação maior.';
    }

    return '' +
      '<div class="fitness-total">' + melhor.fitness + '</div>' +
      '<p>Melhor afinidade encontrada, na <strong>geração ' + melhor.geracao +
      '</strong>. Isso corresponde a <strong>' + arredondar(pct, 1) + '%</strong> do ótimo global (' +
      estado.otimo + ').</p>' +
      chips(melhor.cromossomo, { rotulo: 'Melhor arranjo' }) +
      '<p><strong>Ordem dos assentos:</strong> ' + esc(nomesDaOrdem(melhor.cromossomo)) +
      ' <span class="selo selo--otimo">e volta ao início</span></p>' +
      '<div class="duas-colunas">' +
        '<div class="metrica"><span class="metrica__valor">' + estado.geracao + '</span>' +
          '<span class="metrica__rotulo">gerações executadas</span></div>' +
        '<div class="metrica"><span class="metrica__valor">' + primeiro.melhor + ' → ' +
          melhor.fitness + '</span><span class="metrica__rotulo">melhor fitness (início → fim)</span></div>' +
        '<div class="metrica"><span class="metrica__valor">' + arredondar(primeiro.media, 1) + ' → ' +
          arredondar(ultimo.media, 1) + '</span><span class="metrica__rotulo">média da população</span></div>' +
        '<div class="metrica"><span class="metrica__valor">' + estado.otimo + '</span>' +
          '<span class="metrica__rotulo">ótimo global (força bruta)</span></div>' +
      '</div>' +
      '<p class="aviso aviso--destaque">' + esc(comentario) + '</p>' +
      '<p>O ótimo global é único a menos de rotação e de inversão do sentido da mesa: ' +
      esc(nomesDaOrdem(DADOS.otimo.ordem)) + ' tem a mesma afinidade no sentido contrário.</p>' +
      '<p>População final: melhor ' + (ultimo ? ultimo.melhor : '—') + ', média ' +
        (ultimo ? arredondar(ultimo.media, 1) : '—') + ' e pior ' +
        (ultimo ? ultimo.pior : '—') + '.</p>';
  }

  /* ----------------------------------------------------------
   * Documentação — exemplos estáticos
   * ---------------------------------------------------------- */
  function gerarExemplosDocumentacao() {
    try {
      if (!window.AG || !window.VIS) return;

      var afinidades = DADOS.afinidades;
      var n = DADOS.convidados.length;
      var rng = AG.criarRng(67);
      var populacao = AG.gerarPopulacao(10, n, afinidades, rng);
      populacao.sort(function (a, b) { return b.fitness - a.fitness; });
      var melhor = populacao[0];
      var avaliacao = AG.avaliar(melhor.cromossomo, afinidades);
      var selecao = AG.selecionar(populacao, 4, 3, rng);
      var pai1 = selecao.selecionados[0];
      var pai2 = selecao.selecionados[1];
      var ox = AG.cruzamentoOX(pai1.individuo.cromossomo, pai2.individuo.cromossomo, rng);
      var mutacao = AG.mutacaoTroca(ox.filhos[0].cromossomo, rng);
      var ox2 = AG.cruzamentoOX(
        selecao.selecionados[2].individuo.cromossomo,
        selecao.selecionados[3].individuo.cromossomo,
        rng
      );
      var filhos = [
        {
          cromossomo: mutacao.depois.slice(),
          fitness: AG.fitness(mutacao.depois, afinidades),
          mutado: true
        },
        {
          cromossomo: ox.filhos[1].cromossomo.slice(),
          fitness: ox.filhos[1].fitness,
          mutado: false
        },
        {
          cromossomo: ox2.filhos[0].cromossomo.slice(),
          fitness: ox2.filhos[0].fitness,
          mutado: false
        },
        {
          cromossomo: ox2.filhos[1].cromossomo.slice(),
          fitness: ox2.filhos[1].fitness,
          mutado: false
        }
      ];
      var nova = AG.novaPopulacao({
        populacao: populacao,
        filhos: filhos,
        tamanho: 10,
        elitismo: 2,
        nConvidados: n,
        afinidades: afinidades,
        rng: rng
      });
      var simulacao = AG.simular({
        afinidades: afinidades,
        nConvidados: n,
        tamanhoPopulacao: 10,
        geracoes: 25,
        taxaMutacao: 0.15,
        tamanhoTorneio: 3,
        elitismo: 2,
        semente: 67
      });

      preencherCromossomoExemplo();
      preencherPopulacaoExemplo(populacao);
      preencherFitnessExemplo(melhor, avaliacao);
      preencherSelecaoExemplo(selecao);
      preencherCruzamentoExemplo(ox, pai1, pai2);
      preencherMutacaoExemplo(mutacao, ox.filhos[0]);
      preencherSubstituicaoExemplo(nova);
      preencherResultadoExemplo(simulacao);

      var tabela = $('tabelaAfinidades');
      if (tabela) {
        VIS.renderizarTabelaAfinidades(tabela, {
          afinidades: afinidades,
          convidados: DADOS.convidados
        });
      }
    } catch (erro) {
      console.error('Falha ao gerar os exemplos da documentação:', erro);
    }
  }

  function preencher(containerId, html) {
    var el = $(containerId);
    if (el) el.innerHTML = html;
    return el;
  }

  function criarMiniMesa(containerId, ordem, opcoes) {
    var container = $(containerId);
    if (!container || !window.VIS) return;
    var canvas = document.createElement('canvas');
    canvas.className = 'mini-canvas';
    canvas.setAttribute('role', 'img');
    canvas.setAttribute('aria-label', 'Mesa com ' + nomesDaOrdem(ordem));
    container.appendChild(canvas);

    var desenhar = function () {
      try {
        VIS.desenharMesa(canvas, opcoesMesaBase(ordem, opcoes));
      } catch (erro) {
        console.error('Erro ao desenhar a mini mesa:', erro);
      }
    };

    if (typeof requestAnimationFrame === 'function') {
      requestAnimationFrame(desenhar);
    } else {
      setTimeout(desenhar, 30);
    }
  }

  function preencherCromossomoExemplo() {
    var el = preencher('exCromossomo',
      '<div class="chips">' + chips(CROMOSSOMO_EXEMPLO, {}) + '</div>' +
      '<p>No assento 1 senta <strong>' + esc(DADOS.nome(CROMOSSOMO_EXEMPLO[0])) +
      '</strong>; no assento 8, <strong>' +
      esc(DADOS.nome(CROMOSSOMO_EXEMPLO[CROMOSSOMO_EXEMPLO.length - 1])) +
      '</strong>, que é vizinho do assento 1.</p>');

    if (el) {
      criarMiniMesa('exCromossomo', CROMOSSOMO_EXEMPLO, {
        mostrarValores: false,
        titulo: 'ordem circular',
        subtitulo: '8 assentos'
      });
      // Move o canvas para antes do texto explicativo
      var canvas = el.querySelector('.mini-canvas');
      if (canvas) el.insertBefore(canvas, el.firstChild);
    }
  }

  function preencherPopulacaoExemplo(populacao) {
    var el = preencher('exPopulacao',
      '<p>Amostra de 4 dos 10 arranjos sorteados. Cada um é avaliado pela soma das afinidades dos vizinhos.</p>' +
      '<div id="docListaPopulacao"></div>' +
      '<p class="aviso">Na simulação, a lista completa aparece ao lado da mesa.</p>');

    var lista = $('docListaPopulacao');
    if (el && lista) {
      try {
        VIS.renderizarPopulacao(lista, populacao.slice(0, 4), { compacto: true });
      } catch (erro) {
        console.error('Erro ao listar a população de exemplo:', erro);
      }
    }
  }

  function preencherFitnessExemplo(individuo, avaliacao) {
    var linhas = avaliacao.pares.map(function (par) {
      return '<tr>' +
        '<td>' + esc(DADOS.nome(par.a)) + ' × ' + esc(DADOS.nome(par.b)) + '</td>' +
        '<td>' + valorColorido(par.valor) + '</td>' +
        '</tr>';
    }).join('');

    preencher('exFitness',
      '<div class="fitness-total">' + avaliacao.total + '</div>' +
      '<p><code>fitness = Σ afinidade(vizinho_i, vizinho_i+1)</code></p>' +
      '<table class="tabela tabela--compacta">' +
        '<thead><tr><th>Par vizinho</th><th>Afinidade</th></tr></thead>' +
        '<tbody>' + linhas + '</tbody>' +
      '</table>' +
      '<p>Exemplo: ' + esc(nomesDaOrdem(individuo.cromossomo)) + '.</p>');
  }

  function preencherSelecaoExemplo(selecao) {
    var torneio = selecao.torneios[0];
    if (!torneio) {
      preencher('exSelecao', '<p class="vazio">Sem torneios para exibir.</p>');
      return;
    }

    var participantes = torneio.participantes.map(function (p) {
      return '<li>Posição #' + (p.indice + 1) + ' — fitness <strong>' + p.fitness + '</strong></li>';
    }).join('');

    preencher('exSelecao',
      '<p>Um torneio com k = 3 sorteia três indivíduos diferentes:</p>' +
      '<ul>' + participantes + '</ul>' +
      '<p>O vencedor é <strong>#' + (torneio.vencedor.indice + 1) +
      '</strong>, com fitness ' + torneio.vencedor.fitness + '.</p>' +
      '<p class="aviso">Repetindo o processo (e evitando repetir vencedores) obtemos os 4 pais.</p>');
  }

  function preencherCruzamentoExemplo(ox, pai1, pai2) {
    var inicio = ox.cortes[0];
    var fim = ox.cortes[1];
    var posicoes = [];
    for (var i = inicio; i <= fim; i++) posicoes.push(i);

    preencher('exCruzamento',
      '<p><strong>Pai 1:</strong></p>' + chips(ox.pai1, { destaque: posicoes }) +
      '<p><strong>Pai 2:</strong></p>' + chips(ox.pai2, { destaque: posicoes }) +
      '<p class="seta">↓ cortes entre as posições ' + (inicio + 1) + ' e ' + (fim + 1) + '</p>' +
      '<p><strong>Filho 1:</strong></p>' + chips(ox.filhos[0].cromossomo, { origens: ox.filhos[0].mapa }) +
      '<p><strong>Filho 2:</strong></p>' + chips(ox.filhos[1].cromossomo, { origens: ox.filhos[1].mapa }) +
      '<p class="aviso">Cores indicam a origem de cada gene. O trecho destacado é copiado ' +
      'sem alteração; o restante mantém a ordem do outro pai, sem duplicar convidados.</p>');
  }

  function preencherMutacaoExemplo(mutacao, filhoOriginal) {
    var antesFit = AG.fitness(mutacao.antes, DADOS.afinidades);
    var depoisFit = AG.fitness(mutacao.depois, DADOS.afinidades);

    preencher('exMutacao',
      '<p><strong>Antes:</strong></p>' +
      chips(mutacao.antes, { destaque: [mutacao.posA, mutacao.posB] }) +
      '<p><strong>Depois:</strong></p>' +
      chips(mutacao.depois, { destaque: [mutacao.posA, mutacao.posB] }) +
      '<p>Trocou <strong>' + esc(DADOS.nome(mutacao.antes[mutacao.posA])) +
      '</strong> com <strong>' + esc(DADOS.nome(mutacao.antes[mutacao.posB])) +
      '</strong>. Fitness: ' + antesFit + ' → <strong>' + depoisFit + '</strong>.</p>' +
      '<p class="aviso">A troca preserva a permutação: todos os convidados continuam na mesa.</p>');
  }

  function preencherSubstituicaoExemplo(nova) {
    var contagem = { elite: 0, filho: 0, remanescente: 0, imigrante: 0 };
    nova.populacao.forEach(function (ind) {
      if (contagem[ind.origem] != null) contagem[ind.origem]++;
    });

    var eliminados = nova.eliminados.map(function (ind) {
      return '<li>' + esc(nomesDaOrdem(ind.cromossomo)) +
        ' — fitness ' + ind.fitness + '</li>';
    }).join('');

    preencher('exSubstituicao',
      '<p>Uma geração substituída com elitismo 2:</p>' +
      '<ul>' +
        '<li><strong>Elite:</strong> ' + contagem.elite + ' melhores preservados</li>' +
        '<li><strong>Filhos:</strong> ' + contagem.filho + '</li>' +
        '<li><strong>Remanescentes:</strong> ' + contagem.remanescente + '</li>' +
      '</ul>' +
      '<p>Melhor fitness da nova população: <strong>' + nova.resumo.melhor +
      '</strong>; média ' + arredondar(nova.resumo.media, 1) + '.</p>' +
      (eliminados
        ? '<p><strong>Eliminados:</strong></p><ul>' + eliminados + '</ul>'
        : '') +
      '<p class="aviso">Copiar os melhores garante que o fitness máximo nunca caia.</p>');
  }

  function preencherResultadoExemplo(simulacao) {
    var melhor = simulacao.melhorGlobal;
    preencher('exResultado',
      '<p>Execução de exemplo (semente 67): melhor fitness <strong>' +
      melhor.fitness + '</strong> na geração <strong>' + melhor.geracao + '</strong>.</p>' +
      chips(melhor.cromossomo, {}) +
      '<p>' + esc(nomesDaOrdem(melhor.cromossomo)) + ' (e volta ao início).</p>' +
      '<p class="aviso">O ótimo global é ' + estado.otimo + ', confirmado por força bruta.</p>');
  }

  /* ----------------------------------------------------------
   * API pública
   * ---------------------------------------------------------- */
  function obterEstado() {
    return {
      etapa: estado.etapa,
      geracao: estado.geracao,
      populacao: estado.populacao.map(function (ind) {
        return {
          cromossomo: ind.cromossomo.slice(),
          fitness: ind.fitness,
          origem: ind.origem || null,
          mutado: !!ind.mutado
        };
      }),
      historico: estado.historico.map(function (h) {
        return { geracao: h.geracao, melhor: h.melhor, media: h.media, pior: h.pior };
      }),
      melhorGlobal: estado.melhorGlobal ? {
        cromossomo: estado.melhorGlobal.cromossomo.slice(),
        fitness: estado.melhorGlobal.fitness,
        geracao: estado.melhorGlobal.geracao
      } : null,
      otimo: estado.otimo,
      auto: estado.auto,
      cfg: Object.assign({}, estado.cfg)
    };
  }

  return {
    iniciar: iniciar,
    irPara: irPara,
    avancar: avancar,
    reiniciar: reiniciar,
    alternarAuto: alternarAuto,
    obterEstado: obterEstado
  };
})();

// Inicializa quando o DOM estiver pronto (scripts no fim do body)
if (document.readyState === 'loading') {
  document.addEventListener('DOMContentLoaded', function () {
    APP.iniciar();
  });
} else {
  APP.iniciar();
}
