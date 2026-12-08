/* ============================================================
 * visualizacao.js — Camada visual do AG da mesa redonda
 * ------------------------------------------------------------
 * Desenha a mesa em canvas, os chips de cromossomo, a lista da
 * população, o gráfico de convergência e a matriz de afinidades.
 *
 * Regras: sem estado global mutável; sem bibliotecas; o canvas é
 * ajustado ao devicePixelRatio antes de cada desenho.
 * ============================================================ */
var VIS = (function () {
  'use strict';

  const TAU = Math.PI * 2;
  const FONTE = "system-ui, 'Segoe UI', sans-serif";

  const CORES = {
    positivo: '#2f8f83',
    positivoTexto: '#26786d',
    negativo: '#c9544a',
    negativoTexto: '#a9473f',
    neutro: '#b9b3a6',
    neutroTexto: '#7a7368',
    ouro: '#b9822a',
    ouroEscuro: '#8a5a17',
    texto: '#3d3a33',
    textoSuave: '#7f786c'
  };

  // Usados somente se dados.js não estiver disponível (ex.: teste isolado).
  const NOMES_PADRAO = [
    'Ana', 'Bruno', 'Carla', 'Diego',
    'Elisa', 'Felipe', 'Gabriela', 'Henrique'
  ];
  const CORES_PADRAO = [
    '#2f7d6b', '#3d6ea8', '#b5544a', '#8a6bbf',
    '#b9822a', '#4f8a3d', '#b8557f', '#52687a'
  ];

  // ------------------------------------------------------------
  // Utilidades gerais
  // ------------------------------------------------------------

  function numero(valor) {
    if (valor === null || valor === undefined || valor === '') return null;
    const n = Number(valor);
    return Number.isFinite(n) ? n : null;
  }

  function escapar(valor) {
    return String(valor === null || valor === undefined ? '' : valor)
      .replace(/&/g, '&amp;')
      .replace(/</g, '&lt;')
      .replace(/>/g, '&gt;')
      .replace(/"/g, '&quot;')
      .replace(/'/g, '&#39;');
  }

  function corPadrao(indice) {
    const i = Number.isInteger(indice) ? indice : 0;
    const pos = ((i % CORES_PADRAO.length) + CORES_PADRAO.length) % CORES_PADRAO.length;
    return CORES_PADRAO[pos];
  }

  function nomePadrao(indice) {
    if (Number.isInteger(indice) && indice >= 0 && indice < NOMES_PADRAO.length) {
      return NOMES_PADRAO[indice];
    }
    return 'Convidado ' + (Number.isFinite(indice) ? indice + 1 : '?');
  }

  function dadosDisponiveis() {
    return (typeof DADOS !== 'undefined' && DADOS && Array.isArray(DADOS.convidados))
      ? DADOS
      : null;
  }

  function convidadoPorId(id) {
    const indice = numero(id);
    const dados = dadosDisponiveis();
    if (dados && indice !== null && dados.convidados[indice]) {
      const c = dados.convidados[indice];
      return { nome: String(c.nome), cor: c.cor || corPadrao(indice) };
    }
    if (indice === null) return { nome: 'Convidado ?', cor: CORES_PADRAO[0] };
    return { nome: nomePadrao(indice), cor: corPadrao(indice) };
  }

  // Normaliza a lista de convidados recebida pela tabela.
  function convidadosBase(lista) {
    const base = [];
    const dados = dadosDisponiveis();
    const origem = (Array.isArray(lista) && lista.length)
      ? lista
      : (dados ? dados.convidados : null);

    if (Array.isArray(origem)) {
      for (let i = 0; i < origem.length; i++) {
        const item = origem[i];
        if (item && typeof item === 'object') {
          base.push({
            nome: item.nome === null || item.nome === undefined ? ('Convidado ' + (i + 1)) : String(item.nome),
            cor: item.cor || corPadrao(i)
          });
        } else if (typeof item === 'string') {
          base.push({ nome: item, cor: corPadrao(i) });
        }
      }
    }

    if (!base.length) {
      for (let i = 0; i < NOMES_PADRAO.length; i++) {
        base.push({ nome: NOMES_PADRAO[i], cor: CORES_PADRAO[i] });
      }
    }
    return base;
  }

  function convidadoEm(base, indice) {
    if (base[indice]) return base[indice];
    return { nome: nomePadrao(indice), cor: corPadrao(indice) };
  }

  // Aceita matriz incompleta: retorna null quando não há valor utilizável.
  function lerAfinidade(afinidades, a, b) {
    if (!Array.isArray(afinidades)) return null;
    const linha = afinidades[a];
    if (!Array.isArray(linha)) return null;
    return numero(linha[b]);
  }

  function formatarNumero(valor) {
    const n = numero(valor);
    if (n === null) return '—';
    if (Math.abs(n - Math.round(n)) < 1e-9) return String(Math.round(n));
    return n.toFixed(1).replace('.', ',');
  }

  function formatarAfinidade(valor) {
    const n = numero(valor);
    if (n === null) return '—';
    const texto = formatarNumero(n);
    return n > 0 ? '+' + texto : texto;
  }

  function listaDeIndices(valor) {
    if (!Array.isArray(valor)) return [];
    const saida = [];
    valor.forEach(function (item) {
      const n = numero(item);
      if (n !== null && Number.isInteger(n)) saida.push(n);
    });
    return saida;
  }

  function fonte(tamanho, peso) {
    const t = Math.max(1, Math.round(tamanho * 100) / 100);
    return (peso || '500') + ' ' + t + 'px ' + FONTE;
  }

  function passoBonito(bruto) {
    if (!Number.isFinite(bruto) || bruto <= 0) return 1;
    const potencia = Math.pow(10, Math.floor(Math.log10(bruto)));
    const fracao = bruto / potencia;
    let fator;
    if (fracao <= 1) fator = 1;
    else if (fracao <= 2) fator = 2;
    else if (fracao <= 5) fator = 5;
    else fator = 10;
    return fator * potencia;
  }

  function caminhoArredondado(ctx, x, y, largura, altura, raio) {
    const r = Math.min(raio, largura / 2, altura / 2);
    ctx.beginPath();
    ctx.moveTo(x + r, y);
    ctx.lineTo(x + largura - r, y);
    ctx.quadraticCurveTo(x + largura, y, x + largura, y + r);
    ctx.lineTo(x + largura, y + altura - r);
    ctx.quadraticCurveTo(x + largura, y + altura, x + largura - r, y + altura);
    ctx.lineTo(x + r, y + altura);
    ctx.quadraticCurveTo(x, y + altura, x, y + altura - r);
    ctx.lineTo(x, y + r);
    ctx.quadraticCurveTo(x, y, x + r, y);
    ctx.closePath();
  }

  // Prepara buffer/transformação do canvas. Retorna null se indisponível.
  function prepararTela(canvas, modo) {
    if (!canvas || typeof canvas.getContext !== 'function') return null;

    let ctx;
    try {
      ctx = canvas.getContext('2d');
    } catch (erro) {
      return null;
    }
    if (!ctx) return null;

    const larguraCliente = Number(canvas.clientWidth) || 0;
    const largura = larguraCliente > 0 ? larguraCliente : 480;

    let altura;
    if (modo === 'quadrado') {
      const alturaCliente = Number(canvas.clientHeight) || 0;
      // A mesa precisa ser quadrada: corrige alturas CSS quebradas.
      if (larguraCliente > 0 && alturaCliente > 0 && Math.abs(alturaCliente - largura) > 2 && canvas.style) {
        canvas.style.height = largura + 'px';
      }
      altura = largura;
    } else {
      altura = Number(canvas.clientHeight) || 0;
      if (altura <= 0) altura = Math.round(largura * 0.52);
    }

    const dpr = Math.max(1, (typeof window !== 'undefined' && window.devicePixelRatio) || 1);
    canvas.width = Math.max(1, Math.round(largura * dpr));
    canvas.height = Math.max(1, Math.round(altura * dpr));

    if (typeof ctx.setTransform === 'function') {
      ctx.setTransform(dpr, 0, 0, dpr, 0, 0);
    }
    if (typeof ctx.clearRect === 'function') {
      ctx.clearRect(0, 0, largura, altura);
    }
    ctx.lineCap = 'round';
    ctx.lineJoin = 'round';

    return { ctx: ctx, largura: largura, altura: altura, dpr: dpr };
  }

  function mensagemCentral(ctx, largura, altura, texto) {
    const tamanho = Math.max(11, Math.min(15, Math.min(largura, altura) * 0.035));
    ctx.font = fonte(tamanho, '500');
    ctx.fillStyle = CORES.textoSuave;
    ctx.textAlign = 'center';
    ctx.textBaseline = 'middle';
    ctx.fillText(texto, largura / 2, altura / 2);
  }

  function quebrarTexto(ctx, texto, larguraMax, maxLinhas) {
    const palavras = String(texto).split(/\s+/).filter(Boolean);
    const linhas = [];
    let atual = '';

    for (let i = 0; i < palavras.length; i++) {
      const teste = atual ? atual + ' ' + palavras[i] : palavras[i];
      if (atual && ctx.measureText(teste).width > larguraMax) {
        linhas.push(atual);
        atual = palavras[i];
        if (linhas.length === maxLinhas) break;
      } else {
        atual = teste;
      }
    }
    if (linhas.length < maxLinhas && atual) linhas.push(atual);

    // Se sobrou texto, sinaliza com reticências na última linha.
    const consumidas = linhas.join(' ').split(/\s+/).filter(Boolean).length;
    if (linhas.length && consumidas < palavras.length) {
      let ultima = linhas[linhas.length - 1];
      while (ultima.length > 1 && ctx.measureText(ultima + '…').width > larguraMax) {
        ultima = ultima.slice(0, -1).trim();
      }
      linhas[linhas.length - 1] = ultima + '…';
    }
    return linhas;
  }

  // ------------------------------------------------------------
  // Chips de cromossomo
  // ------------------------------------------------------------

  function chipsCromossomo(cromossomo, opcoes) {
    const o = opcoes || {};
    const genes = Array.isArray(cromossomo) ? cromossomo : [];
    const origens = Array.isArray(o.origens) ? o.origens : [];
    const destaques = listaDeIndices(o.destaque);
    const compacto = !!o.compacto;
    const rotulo = o.rotulo === null || o.rotulo === undefined ? '' : String(o.rotulo);

    if (!genes.length) {
      return '<div class="chips chips--vazio"><span class="vazio">Sem genes para exibir.</span></div>';
    }

    const partes = [];
    genes.forEach(function (id, indice) {
      const conv = convidadoPorId(id);
      const classes = ['gene'];
      const origem = origens[indice];
      if (origem === 'P1' || origem === 'P2') classes.push('gene--' + origem);
      if (destaques.indexOf(indice) !== -1) classes.push('gene--destaque');

      partes.push(
        '<span class="' + classes.join(' ') + '" role="listitem"' +
        ' title="' + escapar(conv.nome + ' (posição ' + (indice + 1) + ')') + '"' +
        ' style="--gene-cor:' + escapar(conv.cor) + '">' +
          '<span class="gene__ponto" aria-hidden="true" style="background-color:' + escapar(conv.cor) + '"></span>' +
          '<span class="gene__nome">' + escapar(conv.nome) + '</span>' +
        '</span>'
      );
    });

    const classesChips = ['chips'];
    if (compacto) classesChips.push('chips--compactos');

    const nomes = genes.map(function (id) { return convidadoPorId(id).nome; }).join(', ');
    const rotuloAcessivel = rotulo ? (rotulo + ': ' + nomes) : ('Cromossomo: ' + nomes);

    return '<div class="' + classesChips.join(' ') + '" role="list"' +
      ' aria-label="' + escapar(rotuloAcessivel) + '"' +
      (rotulo ? ' data-rotulo="' + escapar(rotulo) + '"' : '') + '>' +
      (rotulo ? '<span class="chips__rotulo" role="presentation">' + escapar(rotulo) + '</span>' : '') +
      partes.join('') +
    '</div>';
  }

  // ------------------------------------------------------------
  // Lista da população
  // ------------------------------------------------------------

  const SELOS = {
    pai: { texto: 'Pai', classe: 'selo--pai' },
    filho: { texto: 'Filho', classe: 'selo--filho' },
    mutado: { texto: 'Mutado', classe: 'selo--mutado' },
    elite: { texto: 'Elite', classe: 'selo--elite' },
    eliminado: { texto: 'Eliminado', classe: 'selo--eliminado' },
    foco: { texto: 'Foco', classe: 'selo--foco' },
    remanescente: { texto: 'Remanescente', classe: 'selo--remanescente' }
  };

  function renderizarPopulacao(container, populacao, opcoes) {
    if (!container) return;
    const o = opcoes || {};
    const lista = Array.isArray(populacao) ? populacao : [];
    const statusPorIndice = (o.statusPorIndice && typeof o.statusPorIndice === 'object')
      ? o.statusPorIndice
      : {};
    const melhor = numero(o.melhorIndice);
    const selecionavel = typeof o.aoSelecionar === 'function';
    const compacto = o.compacto !== false;

    if (!lista.length) {
      container.innerHTML = '<p class="vazio">Nenhum indivíduo na população ainda.</p>';
      return;
    }

    const linhas = [];
    lista.forEach(function (item, indice) {
      const cromossomo = (item && Array.isArray(item.cromossomo)) ? item.cromossomo : [];
      const fitness = numero(item ? item.fitness : null);
      const statusBruto = statusPorIndice[indice];
      const status = statusBruto === null || statusBruto === undefined
        ? ''
        : String(statusBruto).toLowerCase();
      const ehMelhor = melhor !== null && melhor === indice;

      const classes = ['pop-linha'];
      if (SELOS[status]) classes.push('pop-linha--' + status);
      if (ehMelhor) classes.push('pop-linha--melhor');

      const selos = [];
      if (SELOS[status]) {
        selos.push('<span class="selo ' + SELOS[status].classe + '">' + SELOS[status].texto + '</span>');
      }
      if (ehMelhor) {
        selos.push('<span class="selo selo--otimo">Melhor</span>');
      }

      const fitnessTexto = fitness === null ? '—' : formatarNumero(fitness);
      const tituloFitness = 'Afinidade total';

      // Um único item de grade para os selos, mesmo quando há status + melhor.
      const blocoSelos = selos.length
        ? '<span class="pop-selos" style="display:inline-flex;flex-wrap:wrap;gap:4px;justify-content:flex-end;align-items:center;">' +
            selos.join('') +
          '</span>'
        : '';

      const conteudo =
        '<span class="pop-pos">' + (indice + 1) + '</span>' +
        '<div class="pop-cromo">' +
          chipsCromossomo(cromossomo, { compacto: compacto }) +
        '</div>' +
        '<span class="pop-fitness" title="' + escapar(tituloFitness) + '">' + escapar(fitnessTexto) + '</span>' +
        blocoSelos;

      if (selecionavel) {
        linhas.push(
          '<div class="' + classes.join(' ') + '" role="button" tabindex="0" data-indice="' + indice + '"' +
          ' title="Selecionar o indivíduo ' + (indice + 1) + '">' +
          conteudo +
          '</div>'
        );
      } else {
        linhas.push('<div class="' + classes.join(' ') + '">' + conteudo + '</div>');
      }
    });

    container.innerHTML = linhas.join('');

    // Liga os cliques (e o teclado) nas linhas recém-criadas.
    if (selecionavel && typeof container.querySelectorAll === 'function') {
      const botoes = container.querySelectorAll('.pop-linha[data-indice]');
      Array.prototype.forEach.call(botoes, function (botao) {
        function acionar() {
          const indice = Number(botao.getAttribute('data-indice'));
          if (Number.isInteger(indice)) o.aoSelecionar(indice);
        }
        botao.addEventListener('click', acionar);
        botao.addEventListener('keydown', function (evento) {
          if (evento.key === 'Enter' || evento.key === ' ') {
            evento.preventDefault();
            acionar();
          }
        });
      });
    }
  }

  // ------------------------------------------------------------
  // Mesa redonda
  // ------------------------------------------------------------

  function desenharMesa(canvas, opcoes) {
    const tela = prepararTela(canvas, 'quadrado');
    if (!tela) return;

    const o = opcoes || {};
    const ctx = tela.ctx;
    const lado = Math.min(tela.largura, tela.altura);
    if (lado < 20) return;

    const cx = tela.largura / 2;
    const cy = tela.altura / 2;
    const escala = Math.max(0.35, Math.min(1.6, lado / 560));
    const ordem = Array.isArray(o.ordem) ? o.ordem : [];
    const n = ordem.length;

    if (!n) {
      mensagemCentral(ctx, tela.largura, tela.altura, 'Sem ordem para exibir');
      return;
    }

    const raioMesa = lado * 0.30;
    const raioAssento = Math.max(6, Math.min(18, lado * 0.028));
    const mostrarValores = o.mostrarValores !== false;
    const destaqueAssentos = listaDeIndices(o.destaqueAssentos);
    const destaqueArestas = listaDeIndices(o.destaqueArestas);
    const assentoFoco = numero(o.assentoFoco);

    // Assentos distribuídos a partir do topo, no sentido horário.
    const assentos = [];
    for (let i = 0; i < n; i++) {
      const angulo = -Math.PI / 2 + (TAU * i) / n;
      assentos.push({
        indice: i,
        id: ordem[i],
        angulo: angulo,
        x: cx + Math.cos(angulo) * raioMesa,
        y: cy + Math.sin(angulo) * raioMesa
      });
    }

    // Arestas i -> i+1 (a última fecha o círculo).
    const arestas = [];
    if (n > 1) {
      for (let i = 0; i < n; i++) {
        const a = assentos[i];
        const b = assentos[(i + 1) % n];
        const valorLido = lerAfinidade(o.afinidades, a.id, b.id);
        arestas.push({
          indice: i,
          a: a,
          b: b,
          valor: valorLido === null ? 0 : valorLido
        });
      }
    }

    // 1) Toalha circular suave (o restante do canvas fica transparente).
    const raioToalha = raioMesa + raioAssento * 1.35;
    if (typeof ctx.createRadialGradient === 'function') {
      const gradiente = ctx.createRadialGradient(
        cx, cy - raioMesa * 0.35, raioMesa * 0.1,
        cx, cy, raioToalha * 1.1
      );
      gradiente.addColorStop(0, '#fffdf8');
      gradiente.addColorStop(1, '#f1e7d5');
      ctx.fillStyle = gradiente;
    } else {
      ctx.fillStyle = '#faf5eb';
    }
    ctx.beginPath();
    ctx.arc(cx, cy, raioToalha, 0, TAU);
    ctx.fill();
    ctx.strokeStyle = 'rgba(180, 165, 140, 0.38)';
    ctx.lineWidth = Math.max(1, 1.2 * escala);
    ctx.stroke();

    // 2) Anel da mesa.
    ctx.beginPath();
    ctx.arc(cx, cy, raioMesa, 0, TAU);
    ctx.strokeStyle = 'rgba(201, 189, 170, 0.85)';
    ctx.lineWidth = Math.max(1, 1.5 * escala);
    ctx.stroke();

    // 3) Arestas coloridas pela afinidade.
    arestas.forEach(function (aresta) {
      const valor = aresta.valor;
      const cor = valor > 0
        ? CORES.positivo
        : (valor < 0 ? CORES.negativo : CORES.neutro);
      const espessura = (2 + Math.abs(valor) * 1.05) * escala;
      const destacada = destaqueArestas.indexOf(aresta.indice) !== -1;

      ctx.save();
      ctx.strokeStyle = cor;
      ctx.globalAlpha = 0.92;
      ctx.lineWidth = destacada ? espessura * 1.9 : espessura;
      if (destacada) {
        ctx.shadowColor = 'rgba(185, 130, 42, 0.45)';
        ctx.shadowBlur = 6 * escala;
      }
      ctx.beginPath();
      ctx.moveTo(aresta.a.x, aresta.a.y);
      ctx.lineTo(aresta.b.x, aresta.b.y);
      ctx.stroke();
      ctx.restore();
    });

    // 4) Disco central com título e subtítulo.
    const raioCentro = raioMesa * 0.52;
    ctx.beginPath();
    ctx.arc(cx, cy, raioCentro, 0, TAU);
    ctx.fillStyle = 'rgba(255, 253, 248, 0.94)';
    ctx.fill();
    ctx.strokeStyle = 'rgba(190, 177, 155, 0.5)';
    ctx.lineWidth = Math.max(1, escala);
    ctx.stroke();

    let titulo = o.titulo === null || o.titulo === undefined ? '' : String(o.titulo);
    let subtitulo = o.subtitulo === null || o.subtitulo === undefined ? '' : String(o.subtitulo);
    if (!titulo && !subtitulo) titulo = 'Mesa redonda';

    const maxTexto = raioCentro * 1.78;
    let tamanhoTitulo = Math.max(15, Math.min(32, 29 * escala));
    if (titulo) {
      ctx.font = fonte(tamanhoTitulo, '700');
      while (tamanhoTitulo > 10 && ctx.measureText(titulo).width > maxTexto) {
        tamanhoTitulo -= 1;
        ctx.font = fonte(tamanhoTitulo, '700');
      }
    }

    const tamanhoSub = Math.max(9, Math.min(14, 13 * escala));
    ctx.font = fonte(tamanhoSub, '500');
    const linhasSub = subtitulo ? quebrarTexto(ctx, subtitulo, maxTexto * 1.05, 2) : [];

    const alturaTitulo = titulo ? tamanhoTitulo * 1.12 : 0;
    const espacoTitulo = (titulo && linhasSub.length) ? 6 * escala : 0;
    const alturaSub = linhasSub.length * tamanhoSub * 1.32;
    let y = cy - (alturaTitulo + espacoTitulo + alturaSub) / 2;

    ctx.textAlign = 'center';
    ctx.textBaseline = 'top';
    if (titulo) {
      ctx.font = fonte(tamanhoTitulo, '700');
      ctx.fillStyle = '#2f3a33';
      ctx.fillText(titulo, cx, y);
      y += alturaTitulo;
      if (linhasSub.length) {
        ctx.save();
        ctx.strokeStyle = 'rgba(185, 130, 42, 0.55)';
        ctx.lineWidth = Math.max(1, 1.2 * escala);
        ctx.beginPath();
        ctx.moveTo(cx - 12 * escala, y + espacoTitulo / 2);
        ctx.lineTo(cx + 12 * escala, y + espacoTitulo / 2);
        ctx.stroke();
        ctx.restore();
      }
      y += espacoTitulo;
    }
    if (linhasSub.length) {
      ctx.font = fonte(tamanhoSub, '500');
      ctx.fillStyle = CORES.textoSuave;
      linhasSub.forEach(function (linha) {
        ctx.fillText(linha, cx, y);
        y += tamanhoSub * 1.32;
      });
    }

    // 5) Valores das arestas, dentro do anel.
    if (mostrarValores && arestas.length) {
      const raioValor = raioMesa * 0.855;
      const tamanhoValor = Math.max(9, 12 * escala);
      ctx.font = fonte(tamanhoValor, '700');
      ctx.textAlign = 'center';
      ctx.textBaseline = 'middle';

      arestas.forEach(function (aresta) {
        const valor = aresta.valor;
        const angulo = -Math.PI / 2 + (TAU * (aresta.indice + 0.5)) / n;
        const x = cx + Math.cos(angulo) * raioValor;
        const yValor = cy + Math.sin(angulo) * raioValor;
        const destacada = destaqueArestas.indexOf(aresta.indice) !== -1;
        const texto = formatarAfinidade(valor);

        const corBorda = valor > 0
          ? CORES.positivo
          : (valor < 0 ? CORES.negativo : CORES.neutro);
        const corTexto = valor > 0
          ? CORES.positivoTexto
          : (valor < 0 ? CORES.negativoTexto : CORES.neutroTexto);

        const larguraTexto = ctx.measureText(texto).width;
        const largura = larguraTexto + Math.max(8, 9 * escala);
        const alturaCaixa = tamanhoValor + Math.max(5, 5 * escala);

        caminhoArredondado(
          ctx,
          x - largura / 2,
          yValor - alturaCaixa / 2,
          largura,
          alturaCaixa,
          alturaCaixa / 2
        );
        ctx.fillStyle = 'rgba(255, 252, 246, 0.95)';
        ctx.fill();
        ctx.strokeStyle = destacada ? CORES.ouro : corBorda;
        ctx.lineWidth = Math.max(1, (destacada ? 1.8 : 1) * escala);
        ctx.stroke();
        ctx.fillStyle = corTexto;
        ctx.fillText(texto, x, yValor);
      });
    }

    // 6) Assentos e nomes.
    const raioNome = raioMesa + raioAssento + Math.max(8, 12 * escala);
    const tamanhoNome = Math.max(9, Math.min(15, 13.5 * escala));

    assentos.forEach(function (assento) {
      const conv = convidadoPorId(assento.id);
      const focado = assentoFoco !== null && assentoFoco === assento.indice;
      const destacado = destaqueAssentos.indexOf(assento.indice) !== -1;

      // Contorno dourado de destaque/foco.
      if (destacado || focado) {
        ctx.save();
        ctx.beginPath();
        ctx.arc(
          assento.x,
          assento.y,
          raioAssento + (focado ? 5 : 3.5) * escala,
          0,
          TAU
        );
        ctx.strokeStyle = CORES.ouro;
        ctx.lineWidth = Math.max(1, (focado ? 3 : 2) * escala);
        if (focado) {
          ctx.shadowColor = 'rgba(185, 130, 42, 0.45)';
          ctx.shadowBlur = 8 * escala;
        }
        ctx.stroke();
        ctx.restore();
      }

      // Círculo do convidado.
      ctx.beginPath();
      ctx.arc(assento.x, assento.y, raioAssento, 0, TAU);
      ctx.fillStyle = conv.cor;
      ctx.fill();
      ctx.strokeStyle = '#fffdf8';
      ctx.lineWidth = Math.max(1.5, 2.6 * escala);
      ctx.stroke();

      // Número da posição, apenas em tamanhos confortáveis.
      if (raioAssento >= 9) {
        ctx.font = fonte(Math.max(7, 9.5 * escala), '700');
        ctx.fillStyle = '#ffffff';
        ctx.textAlign = 'center';
        ctx.textBaseline = 'middle';
        ctx.fillText(String(assento.indice + 1), assento.x, assento.y + 0.5 * escala);
      }

      // Nome fora do anel, alinhado conforme o ângulo.
      const cos = Math.cos(assento.angulo);
      const sen = Math.sin(assento.angulo);
      let alinhamento = 'center';
      if (cos > 0.35) alinhamento = 'left';
      else if (cos < -0.35) alinhamento = 'right';

      let baseLinha = 'middle';
      if (sen < -0.55) baseLinha = 'bottom';
      else if (sen > 0.55) baseLinha = 'top';

      let xNome = cx + cos * raioNome;
      const yNome = cy + sen * raioNome;
      if (alinhamento === 'left') xNome += 1.5 * escala;
      else if (alinhamento === 'right') xNome -= 1.5 * escala;

      ctx.font = fonte(tamanhoNome, focado ? '700' : '600');
      ctx.fillStyle = focado ? CORES.ouroEscuro : CORES.texto;
      ctx.textAlign = alinhamento;
      ctx.textBaseline = baseLinha;
      ctx.fillText(conv.nome, xNome, yNome);
    });
  }

  // ------------------------------------------------------------
  // Gráfico de convergência
  // ------------------------------------------------------------

  function desenharConvergencia(canvas, opcoes) {
    const tela = prepararTela(canvas, 'grafico');
    if (!tela) return;

    const o = opcoes || {};
    const ctx = tela.ctx;
    const largura = tela.largura;
    const altura = tela.altura;
    const historico = Array.isArray(o.historico) ? o.historico : [];
    const pontos = [];

    historico.forEach(function (item, indice) {
      const h = item || {};
      const geracao = numero(h.geracao);
      const melhor = numero(h.melhor);
      const media = numero(h.media);
      const pior = numero(h.pior);
      if (melhor === null && media === null && pior === null) return;
      pontos.push({
        geracao: geracao === null ? indice + 1 : geracao,
        melhor: melhor,
        media: media,
        pior: pior
      });
    });

    if (!pontos.length) {
      mensagemCentral(ctx, largura, altura, 'Aguardando a primeira geração…');
      return;
    }

    pontos.sort(function (a, b) { return a.geracao - b.geracao; });

    let gMin = pontos[0].geracao;
    let gMax = pontos[0].geracao;
    pontos.forEach(function (p) {
      if (p.geracao < gMin) gMin = p.geracao;
      if (p.geracao > gMax) gMax = p.geracao;
    });
    const geracaoAtual = numero(o.geracaoAtual);
    if (geracaoAtual !== null && geracaoAtual > gMax) gMax = geracaoAtual;
    if (gMax === gMin) gMax = gMin + 1;

    const otimo = numero(o.otimo);

    // Domínio vertical: inclui o zero para dar referência visual.
    const valores = [0];
    pontos.forEach(function (p) {
      [p.melhor, p.media, p.pior].forEach(function (v) {
        if (v !== null) valores.push(v);
      });
    });
    if (otimo !== null) valores.push(otimo);

    let yMin = Math.min.apply(null, valores);
    let yMax = Math.max.apply(null, valores);
    if (yMax - yMin < 1) {
      yMin -= 0.5;
      yMax += 0.5;
    }
    const passoY = passoBonito((yMax - yMin) / 4);
    yMin = Math.floor(yMin / passoY) * passoY;
    yMax = Math.ceil(yMax / passoY) * passoY;
    if (yMax === yMin) yMax = yMin + passoY;

    // Legendas (podem ocupar mais de uma linha em telas estreitas).
    const itensLegenda = [
      { texto: 'Melhor', cor: CORES.positivo, tracejado: false, largura: 2.2 },
      { texto: 'Média', cor: '#3d6ea8', tracejado: true, largura: 1.8 },
      { texto: 'Pior', cor: CORES.neutro, tracejado: false, largura: 1.4 }
    ];
    if (otimo !== null) {
      itensLegenda.push({
        texto: 'Ótimo ' + formatarNumero(otimo),
        cor: CORES.ouro,
        tracejado: true,
        largura: 1.5
      });
    }

    const margemEsq = largura >= 380 ? 46 : 38;
    const margemDir = 14;
    const margemBaixo = 30;
    const larguraPlot = Math.max(24, largura - margemEsq - margemDir);
    const tamanhoLegenda = largura >= 380 ? 11 : 10;

    ctx.font = fonte(tamanhoLegenda, '600');
    const posicoesLegenda = [];
    let lx = margemEsq;
    let ly = 12;
    itensLegenda.forEach(function (item) {
      const larguraItem = 20 + ctx.measureText(item.texto).width;
      if (lx > margemEsq && lx + larguraItem > largura - margemDir) {
        lx = margemEsq;
        ly += 17;
      }
      posicoesLegenda.push({ x: lx, y: ly, item: item });
      lx += larguraItem + 16;
    });

    let plotTop = ly + 22;
    let plotAltura = altura - plotTop - margemBaixo;
    if (plotAltura < 24) {
      plotTop = Math.max(18, altura * 0.36);
      plotAltura = Math.max(20, altura - plotTop - margemBaixo);
    }

    const x0 = margemEsq;
    const y0 = plotTop;
    const w = larguraPlot;
    const h = plotAltura;

    const mapX = function (geracao) {
      return x0 + ((geracao - gMin) / (gMax - gMin)) * w;
    };
    const mapY = function (valor) {
      return y0 + h - ((valor - yMin) / (yMax - yMin)) * h;
    };

    // Desenha a legenda.
    ctx.font = fonte(tamanhoLegenda, '600');
    posicoesLegenda.forEach(function (pos) {
      const item = pos.item;
      ctx.save();
      ctx.strokeStyle = item.cor;
      ctx.lineWidth = item.largura;
      ctx.setLineDash(item.tracejado ? [5, 4] : []);
      ctx.beginPath();
      ctx.moveTo(pos.x, pos.y);
      ctx.lineTo(pos.x + 14, pos.y);
      ctx.stroke();
      ctx.restore();

      ctx.fillStyle = '#5f5a50';
      ctx.textAlign = 'left';
      ctx.textBaseline = 'middle';
      ctx.fillText(item.texto, pos.x + 19, pos.y);
    });

    // Grade horizontal e rótulos do eixo Y.
    const tamanhoEixo = largura >= 380 ? 10.5 : 9.5;
    ctx.font = fonte(tamanhoEixo, '500');
    ctx.textAlign = 'right';
    ctx.textBaseline = 'middle';

    const ticksY = [];
    for (let v = yMin; v <= yMax + passoY * 1e-6; v += passoY) {
      ticksY.push(Math.abs(v) < 1e-9 ? 0 : Math.round(v * 1e6) / 1e6);
    }
    ticksY.forEach(function (valor) {
      const y = mapY(valor);
      ctx.strokeStyle = Math.abs(valor) < 1e-9
        ? 'rgba(90, 84, 70, 0.3)'
        : 'rgba(120, 112, 96, 0.13)';
      ctx.lineWidth = 1;
      ctx.beginPath();
      ctx.moveTo(x0, y);
      ctx.lineTo(x0 + w, y);
      ctx.stroke();

      ctx.fillStyle = CORES.textoSuave;
      ctx.fillText(formatarNumero(valor), x0 - 7, y);
    });

    // Grade vertical e rótulos do eixo X.
    const divisoesX = Math.max(1, Math.min(8, Math.round(w / 72)));
    const ticksX = [];
    for (let k = 0; k <= divisoesX; k++) {
      const valor = gMin + ((gMax - gMin) * k) / divisoesX;
      const inteiro = Math.round(valor);
      if (ticksX.indexOf(inteiro) === -1) ticksX.push(inteiro);
    }

    ctx.textAlign = 'center';
    ctx.textBaseline = 'top';
    ticksX.forEach(function (geracao) {
      const x = mapX(geracao);
      ctx.strokeStyle = 'rgba(120, 112, 96, 0.1)';
      ctx.lineWidth = 1;
      ctx.beginPath();
      ctx.moveTo(x, y0);
      ctx.lineTo(x, y0 + h);
      ctx.stroke();

      ctx.fillStyle = CORES.textoSuave;
      ctx.fillText(String(geracao), x, y0 + h + 7);
    });

    // Eixos.
    ctx.strokeStyle = 'rgba(120, 112, 96, 0.42)';
    ctx.lineWidth = 1;
    ctx.beginPath();
    ctx.moveTo(x0, y0);
    ctx.lineTo(x0, y0 + h);
    ctx.lineTo(x0 + w, y0 + h);
    ctx.stroke();

    // Faixa entre o pior e o melhor (cinza bem clara).
    for (let i = 1; i < pontos.length; i++) {
      const p1 = pontos[i - 1];
      const p2 = pontos[i];
      if (p1.melhor === null || p1.pior === null || p2.melhor === null || p2.pior === null) continue;

      ctx.beginPath();
      ctx.moveTo(mapX(p1.geracao), mapY(p1.melhor));
      ctx.lineTo(mapX(p2.geracao), mapY(p2.melhor));
      ctx.lineTo(mapX(p2.geracao), mapY(p2.pior));
      ctx.lineTo(mapX(p1.geracao), mapY(p1.pior));
      ctx.closePath();
      ctx.fillStyle = 'rgba(120, 112, 96, 0.1)';
      ctx.fill();
    }

    // Linha do ótimo global (dourada tracejada).
    if (otimo !== null) {
      const yOtimo = mapY(otimo);
      ctx.save();
      ctx.strokeStyle = 'rgba(185, 130, 42, 0.85)';
      ctx.lineWidth = 1.5;
      ctx.setLineDash([6, 4]);
      ctx.beginPath();
      ctx.moveTo(x0, yOtimo);
      ctx.lineTo(x0 + w, yOtimo);
      ctx.stroke();
      ctx.restore();
    }

    // Segmentos de linha (com suporte a lacunas nos dados).
    function segmentos(campo) {
      const saida = [];
      let atual = [];
      pontos.forEach(function (p) {
        const valor = p[campo];
        if (valor === null) {
          if (atual.length) saida.push(atual);
          atual = [];
        } else {
          atual.push({ x: mapX(p.geracao), y: mapY(valor) });
        }
      });
      if (atual.length) saida.push(atual);
      return saida;
    }

    function desenharSerie(campo, cor, tracejada, espessura) {
      ctx.save();
      ctx.strokeStyle = cor;
      ctx.fillStyle = cor;
      ctx.lineWidth = espessura;
      ctx.setLineDash(tracejada ? [5, 4] : []);
      segmentos(campo).forEach(function (segmento) {
        if (segmento.length === 1) {
          ctx.beginPath();
          ctx.arc(segmento[0].x, segmento[0].y, 2.4, 0, TAU);
          ctx.fill();
          return;
        }
        ctx.beginPath();
        segmento.forEach(function (ponto, indice) {
          if (indice === 0) ctx.moveTo(ponto.x, ponto.y);
          else ctx.lineTo(ponto.x, ponto.y);
        });
        ctx.stroke();
      });
      ctx.restore();
    }

    // Pior (cinza), média (azul tracejada) e melhor (verde sólida).
    desenharSerie('pior', 'rgba(150, 143, 128, 0.75)', false, 1.2);
    desenharSerie('media', '#3d6ea8', true, 1.8);
    desenharSerie('melhor', CORES.positivo, false, 2.2);

    // Realce no último ponto do melhor.
    let ultimoMelhor = null;
    pontos.forEach(function (p) {
      if (p.melhor !== null) ultimoMelhor = p;
    });
    if (ultimoMelhor) {
      ctx.beginPath();
      ctx.arc(mapX(ultimoMelhor.geracao), mapY(ultimoMelhor.melhor), 3.2, 0, TAU);
      ctx.fillStyle = CORES.positivo;
      ctx.fill();
      ctx.strokeStyle = '#fffdf8';
      ctx.lineWidth = 1.5;
      ctx.stroke();
    }
  }

  // ------------------------------------------------------------
  // Matriz de afinidades
  // ------------------------------------------------------------

  function corDaCelula(valor) {
    const forca = Math.min(5, Math.abs(valor)) / 5;
    const alfa = (0.1 + forca * 0.18).toFixed(3);
    if (valor > 0) {
      return { fundo: 'rgba(47, 143, 131, ' + alfa + ')', texto: '#1f665c' };
    }
    if (valor < 0) {
      return { fundo: 'rgba(201, 84, 74, ' + alfa + ')', texto: '#8f3730' };
    }
    return { fundo: '#f1ece2', texto: '#756e61' };
  }

  function conjuntoDestaques(pares) {
    const conjunto = new Set();
    if (!Array.isArray(pares)) return conjunto;
    pares.forEach(function (par) {
      if (!Array.isArray(par) || par.length < 2) return;
      const a = numero(par[0]);
      const b = numero(par[1]);
      if (a === null || b === null) return;
      conjunto.add(a + ':' + b);
      conjunto.add(b + ':' + a);
    });
    return conjunto;
  }

  function renderizarTabelaAfinidades(container, opcoes) {
    if (!container) return;

    const o = opcoes || {};
    const matriz = Array.isArray(o.afinidades) ? o.afinidades : [];
    if (!matriz.length) {
      container.innerHTML = '<p class="vazio">Matriz de afinidades indisponível.</p>';
      return;
    }

    const base = convidadosBase(o.convidados);
    const n = matriz.length;
    const destaques = conjuntoDestaques(o.destaquePares);

    const cabecalhos = [
      '<th scope="col" class="matriz-canto">' +
        '<span class="so-leitor">Convidado</span>' +
        '<span aria-hidden="true">×</span>' +
      '</th>'
    ];
    for (let c = 0; c < n; c++) {
      const conv = convidadoEm(base, c);
      cabecalhos.push(
        '<th scope="col" class="matriz-nome">' +
          '<span class="gene__ponto" aria-hidden="true" style="background-color:' + escapar(conv.cor) + '"></span>' +
          '<span>' + escapar(conv.nome) + '</span>' +
        '</th>'
      );
    }

    const linhas = [];
    for (let l = 0; l < n; l++) {
      const convLinha = convidadoEm(base, l);
      const celulas = [
        '<th scope="row" class="matriz-nome">' +
          '<span class="gene__ponto" aria-hidden="true" style="background-color:' + escapar(convLinha.cor) + '"></span>' +
          '<span>' + escapar(convLinha.nome) + '</span>' +
        '</th>'
      ];

      for (let c = 0; c < n; c++) {
        const convColuna = convidadoEm(base, c);
        const valor = lerAfinidade(matriz, l, c);
        const diagonal = l === c;
        const destaque = destaques.has(l + ':' + c);

        let classes = 'matriz-celula';
        let estilo = '';
        let conteudo = '—';
        let titulo = convLinha.nome + ' × ' + convColuna.nome + ': —';

        if (diagonal) {
          classes += ' matriz-celula--diagonal';
          estilo = 'background-color:#f8f4ec;color:#a89f90;';
        } else if (valor === null) {
          classes += ' matriz-celula--neutra';
          estilo = 'background-color:#f1ece2;color:#756e61;';
        } else {
          const cores = corDaCelula(valor);
          classes += ' matriz-celula--' + (valor > 0 ? 'positiva' : (valor < 0 ? 'negativa' : 'neutra'));
          estilo = 'background-color:' + cores.fundo + ';color:' + cores.texto + ';';
          conteudo = formatarAfinidade(valor);
          titulo = convLinha.nome + ' × ' + convColuna.nome + ': ' + formatarAfinidade(valor);
        }

        if (destaque) {
          estilo += 'box-shadow:inset 0 0 0 2px #b9822a;';
        }

        celulas.push(
          '<td class="' + classes + '" style="' + escapar(estilo) + '" title="' + escapar(titulo) + '">' +
            escapar(conteudo) +
          '</td>'
        );
      }

      linhas.push('<tr>' + celulas.join('') + '</tr>');
    }

    const legenda =
      '<div class="legenda-cores" aria-label="Legenda de cores da matriz">' +
        '<span style="display:inline-flex;align-items:center;gap:6px;margin-right:14px;">' +
          '<span aria-hidden="true" style="display:inline-block;width:14px;height:14px;border-radius:4px;' +
          'background:rgba(47,143,131,0.24);border:1px solid rgba(47,143,131,0.55);"></span>' +
          'Positiva (+1 a +5)' +
        '</span>' +
        '<span style="display:inline-flex;align-items:center;gap:6px;margin-right:14px;">' +
          '<span aria-hidden="true" style="display:inline-block;width:14px;height:14px;border-radius:4px;' +
          'background:#f1ece2;border:1px solid #d9d0bf;"></span>' +
          'Neutra (0)' +
        '</span>' +
        '<span style="display:inline-flex;align-items:center;gap:6px;margin-right:14px;">' +
          '<span aria-hidden="true" style="display:inline-block;width:14px;height:14px;border-radius:4px;' +
          'background:rgba(201,84,74,0.24);border:1px solid rgba(201,84,74,0.55);"></span>' +
          'Negativa (−5 a −1)' +
        '</span>' +
      '</div>';

    container.innerHTML =
      '<div class="matriz-wrap">' +
        '<table class="tabela tabela--compacta matriz-afinidades">' +
          '<caption class="so-leitor">Matriz de afinidades entre os convidados. ' +
            'Linhas e colunas representam as mesmas pessoas; a diagonal não tem afinidade consigo mesma.</caption>' +
          '<thead><tr>' + cabecalhos.join('') + '</tr></thead>' +
          '<tbody>' + linhas.join('') + '</tbody>' +
        '</table>' +
      '</div>' +
      legenda;
  }

  // ------------------------------------------------------------
  // API pública
  // ------------------------------------------------------------

  return {
    chipsCromossomo: chipsCromossomo,
    renderizarPopulacao: renderizarPopulacao,
    desenharMesa: desenharMesa,
    desenharConvergencia: desenharConvergencia,
    renderizarTabelaAfinidades: renderizarTabelaAfinidades
  };
})();
