/* ============================================================
 * ag.js — Motor genético do problema da mesa redonda
 * ------------------------------------------------------------
 * Funções puras, sem DOM e sem dependências externas.
 * Toda a aleatoriedade vem de um rng recebido (mulberry32).
 * Indivíduo = { cromossomo: number[], fitness: number }.
 * ============================================================ */
var AG = (function () {
  'use strict';

  // ------------------------------------------------------------
  // 3.1 Utilidades
  // ------------------------------------------------------------

  // PRNG determinístico mulberry32: mesma semente => mesma sequência.
  function criarRng(semente) {
    let a = (Number(semente) || 0) >>> 0;
    return function rng() {
      a = (a + 0x6D2B79F5) >>> 0;
      let t = a;
      t = Math.imul(t ^ (t >>> 15), t | 1);
      t ^= t + Math.imul(t ^ (t >>> 7), t | 61);
      return ((t ^ (t >>> 14)) >>> 0) / 4294967296;
    };
  }

  // Fisher-Yates sobre uma cópia: nunca muta o array de entrada.
  function embaralhar(array, rng) {
    const copia = array.slice();
    for (let i = copia.length - 1; i > 0; i--) {
      const j = Math.floor(rng() * (i + 1));
      const tmp = copia[i];
      copia[i] = copia[j];
      copia[j] = tmp;
    }
    return copia;
  }

  // Soma circular das afinidades: inclui a aresta último -> primeiro.
  function fitness(cromossomo, afinidades) {
    const n = cromossomo.length;
    if (n === 0) return 0;
    let total = 0;
    for (let i = 0; i < n; i++) {
      total += afinidades[cromossomo[i]][cromossomo[(i + 1) % n]];
    }
    return total;
  }

  // Detalha par a par o cálculo do fitness (n arestas).
  function avaliar(cromossomo, afinidades) {
    const n = cromossomo.length;
    const pares = [];
    let total = 0;
    for (let i = 0; i < n; i++) {
      const a = cromossomo[i];
      const b = cromossomo[(i + 1) % n];
      const valor = afinidades[a][b];
      total += valor;
      pares.push({ indice: i, a, b, valor });
    }
    return { total, pares };
  }

  // Cria um indivíduo copiando o cromossomo (entrada intacta).
  function criarIndividuo(cromossomo, afinidades) {
    const copia = cromossomo.slice();
    return { cromossomo: copia, fitness: fitness(copia, afinidades) };
  }

  // Chave textual de um cromossomo, usada para deduplicar.
  function chave(cromossomo) {
    return cromossomo.join(',');
  }

  // Gera a próxima permutação lexicográfica in-place; false no fim.
  function proximaPermutacao(arr) {
    let i = arr.length - 2;
    while (i >= 0 && arr[i] >= arr[i + 1]) i--;
    if (i < 0) return false;
    let j = arr.length - 1;
    while (arr[j] <= arr[i]) j--;
    const tmp = arr[i];
    arr[i] = arr[j];
    arr[j] = tmp;
    for (let a = i + 1, b = arr.length - 1; a < b; a++, b--) {
      const t = arr[a];
      arr[a] = arr[b];
      arr[b] = t;
    }
    return true;
  }

  // Copia rasa de um indivíduo preservando propriedades extras.
  function copiarIndividuo(individuo) {
    return Object.assign({}, individuo, { cromossomo: individuo.cromossomo.slice() });
  }

  // Normaliza um indivíduo: garante cópia e fitness numérico.
  function normalizarIndividuo(individuo, afinidades) {
    const cromossomo = individuo.cromossomo.slice();
    const valido = typeof individuo.fitness === 'number' && isFinite(individuo.fitness);
    return Object.assign({}, individuo, {
      cromossomo,
      fitness: valido ? individuo.fitness : fitness(cromossomo, afinidades)
    });
  }

  // Permutações aleatórias distintas enquanto houver espaço; fallback
  // determinístico (varredura lexicográfica) se as tentativas esgotarem.
  function gerarPopulacao(tamanho, nConvidados, afinidades, rng) {
    const alvo = Math.max(0, Math.floor(tamanho));
    if (alvo === 0) return [];
    const n = Math.max(0, Math.floor(nConvidados));
    const base = [];
    for (let i = 0; i < n; i++) base.push(i);

    const vistos = new Set();
    const resultado = [];
    const limiteTentativas = Math.max(50, alvo * 30);

    for (let t = 0; t < limiteTentativas && resultado.length < alvo; t++) {
      const cromossomo = embaralhar(base, rng);
      const k = chave(cromossomo);
      if (!vistos.has(k)) {
        vistos.add(k);
        resultado.push(criarIndividuo(cromossomo, afinidades));
      }
    }

    // Fallback determinístico: percorre permutações em ordem lexicográfica.
    if (resultado.length < alvo) {
      const atual = base.slice();
      let restantes = 100000;
      do {
        restantes--;
        const k = chave(atual);
        if (!vistos.has(k)) {
          vistos.add(k);
          resultado.push(criarIndividuo(atual, afinidades));
        }
        if (resultado.length >= alvo) break;
      } while (restantes > 0 && proximaPermutacao(atual));
    }

    // Último recurso: espaço de permutações esgotado, aceita repetição.
    while (resultado.length < alvo) {
      resultado.push(criarIndividuo(embaralhar(base, rng), afinidades));
    }
    return resultado;
  }

  // Força bruta: fixa o convidado 0 no assento 0 e permuta os demais.
  function otimoForcaBruta(afinidades) {
    const n = afinidades.length;
    if (n > 9) throw new Error('otimoForcaBruta aceita no máximo 9 convidados.');
    if (n === 0) return { fitness: 0, ordens: [], totalAvaliado: 0 };

    let melhor = -Infinity;
    let ordens = [];
    let totalAvaliado = 0;
    const usados = new Array(n).fill(false);
    usados[0] = true;

    function visitar(atual) {
      if (atual.length === n) {
        totalAvaliado++;
        const valor = fitness(atual, afinidades);
        if (valor > melhor) {
          melhor = valor;
          ordens = [atual.slice()];
        } else if (valor === melhor) {
          ordens.push(atual.slice());
        }
        return;
      }
      for (let i = 1; i < n; i++) {
        if (!usados[i]) {
          usados[i] = true;
          atual.push(i);
          visitar(atual);
          atual.pop();
          usados[i] = false;
        }
      }
    }

    visitar([0]);
    return { fitness: melhor, ordens, totalAvaliado };
  }

  // ------------------------------------------------------------
  // 3.2 Seleção
  // ------------------------------------------------------------

  // Sorteia participantes distintos e devolve o de maior fitness.
  // Empates no topo são resolvidos por sorteio com o rng.
  function torneio(populacao, tamanhoTorneio, rng) {
    const n = populacao.length;
    if (n === 0) return { participantes: [], vencedor: -1 };

    const k = Math.min(Math.max(1, Math.floor(tamanhoTorneio) || 1), n);
    const indices = [];
    for (let i = 0; i < n; i++) indices.push(i);

    // Amostragem sem reposição (Fisher-Yates parcial).
    for (let i = 0; i < k; i++) {
      const j = i + Math.floor(rng() * (n - i));
      const tmp = indices[i];
      indices[i] = indices[j];
      indices[j] = tmp;
    }
    const participantes = indices.slice(0, k);

    // Encontra o maior fitness entre os participantes.
    let melhorFitness = -Infinity;
    const empatados = [];
    for (let i = 0; i < participantes.length; i++) {
      const valor = populacao[participantes[i]].fitness;
      if (valor > melhorFitness) {
        melhorFitness = valor;
        empatados.length = 0;
        empatados.push(participantes[i]);
      } else if (valor === melhorFitness) {
        empatados.push(participantes[i]);
      }
    }
    const vencedor = empatados[Math.floor(rng() * empatados.length)];
    return { participantes, vencedor };
  }

  // Repete torneios até obter "quantidade" índices distintos e registra
  // cada torneio executado; fallback pelos melhores ainda não escolhidos.
  function selecionar(populacao, quantidade, tamanhoTorneio, rng) {
    const qtd = Math.max(0, Math.floor(quantidade));
    const resultado = { selecionados: [], torneios: [] };
    if (qtd === 0 || populacao.length === 0) return resultado;

    const usados = new Set();
    const maxTorneios = populacao.length * Math.max(4, qtd * 4) + 100;
    let tentativas = 0;

    while (
      resultado.selecionados.length < qtd &&
      usados.size < populacao.length &&
      tentativas < maxTorneios
    ) {
      tentativas++;
      const t = torneio(populacao, tamanhoTorneio, rng);
      resultado.torneios.push({
        participantes: t.participantes.map(function (indice) {
          return { indice, fitness: populacao[indice].fitness };
        }),
        vencedor: { indice: t.vencedor, fitness: populacao[t.vencedor].fitness }
      });
      if (!usados.has(t.vencedor)) {
        usados.add(t.vencedor);
        resultado.selecionados.push({
          indice: t.vencedor,
          individuo: copiarIndividuo(populacao[t.vencedor])
        });
      }
    }

    // Fallback: completa com os melhores ainda não escolhidos.
    const ranking = populacao
      .map(function (ind, indice) {
        return { indice, fitness: ind.fitness };
      })
      .sort(function (a, b) {
        return b.fitness - a.fitness || a.indice - b.indice;
      });

    for (let i = 0; i < ranking.length && resultado.selecionados.length < qtd; i++) {
      const r = ranking[i];
      if (!usados.has(r.indice)) {
        usados.add(r.indice);
        resultado.selecionados.push({
          indice: r.indice,
          individuo: copiarIndividuo(populacao[r.indice])
        });
      }
    }

    // Se quantidade > população, repete os melhores (inevitável).
    let k = 0;
    while (resultado.selecionados.length < qtd) {
      const r = ranking[k % ranking.length];
      resultado.selecionados.push({
        indice: r.indice,
        individuo: copiarIndividuo(populacao[r.indice])
      });
      k++;
    }

    return resultado;
  }

  // ------------------------------------------------------------
  // 3.3 Cruzamento OX (Order Crossover, 2 pontos de corte)
  // ------------------------------------------------------------

  // Sorteia 0 <= i < j <= n-1 com segmento menor que a permutação inteira.
  function sortearCortes(n, rng) {
    const i = Math.floor(rng() * (n - 1));
    const maxSpan = Math.min(n - 1 - i, n - 2);
    const j = i + 1 + Math.floor(rng() * maxSpan);
    return [i, j];
  }

  // Constrói um filho OX: copia o segmento de "base" e preenche o resto
  // com os genes de "doador" na ordem circular a partir de j+1.
  function construirFilhoOX(base, doador, cortes) {
    const n = base.length;
    const i = cortes[0];
    const j = cortes[1];
    const filho = new Array(n).fill(null);
    const noSegmento = new Set();
    const copiado = [];

    for (let k = i; k <= j; k++) {
      filho[k] = base[k];
      noSegmento.add(base[k]);
      copiado.push(base[k]);
    }

    // Ordem dos genes do doador: começa em j+1, sentido circular,
    // ignorando os genes já copiados no segmento.
    const ordem = [];
    for (let passo = 0; passo < n; passo++) {
      const gene = doador[(j + 1 + passo) % n];
      if (!noSegmento.has(gene) && ordem.indexOf(gene) === -1) ordem.push(gene);
    }

    // Preenche as posições livres a partir de (j+1) % n.
    let pos = (j + 1) % n;
    for (let k = 0; k < ordem.length; k++) {
      while (filho[pos] !== null) pos = (pos + 1) % n;
      filho[pos] = ordem[k];
      pos = (pos + 1) % n;
    }

    // Sanidade para entradas inválidas: completa posições com genes faltantes.
    if (filho.indexOf(null) !== -1) {
      const usados = new Set(filho.filter(function (g) { return g !== null; }));
      const faltantes = [];
      for (let g = 0; g < n; g++) if (!usados.has(g)) faltantes.push(g);
      let f = 0;
      for (let k = 0; k < n; k++) {
        if (filho[k] === null && f < faltantes.length) filho[k] = faltantes[f++];
      }
    }

    return { filho, ordem, copiado };
  }

  // Tabela de afinidades para o cruzamento: usa a informada explicitamente;
  // na falta dela, aproveita DADOS quando o projeto estiver carregado (a
  // assinatura do contrato 3.3 não recebe afinidades, mas exige fitness).
  function tabelaDeAfinidades(explicitas) {
    if (Array.isArray(explicitas)) return explicitas;
    if (typeof DADOS !== 'undefined' && DADOS && Array.isArray(DADOS.afinidades)) {
      return DADOS.afinidades;
    }
    return null;
  }

  // Cruzamento OX simétrico: cada filho herda o segmento de um pai e o
  // restante do outro, com mapa de origem por posição.
  // O 4º parâmetro (afinidades) é opcional; sem ele, tenta usar DADOS.
  function cruzamentoOX(pai1, pai2, rng, afinidades) {
    const c1 = Array.isArray(pai1) ? pai1.slice() : pai1.cromossomo.slice();
    const c2 = Array.isArray(pai2) ? pai2.slice() : pai2.cromossomo.slice();
    const n = c1.length;
    const tabela = tabelaDeAfinidades(afinidades);

    // Robustez: sem espaço para 2 cortes válidos, devolve cópias dos pais.
    if (n < 3) {
      return {
        pai1: c1,
        pai2: c2,
        cortes: [0, Math.max(0, n - 1)],
        filhos: [
          {
            cromossomo: c1.slice(),
            fitness: tabela ? fitness(c1, tabela) : null,
            mapa: c1.map(function () { return 'P1'; })
          },
          {
            cromossomo: c2.slice(),
            fitness: tabela ? fitness(c2, tabela) : null,
            mapa: c2.map(function () { return 'P2'; })
          }
        ],
        preenchimento: {
          filho1: { copiado: c1.slice(), ordemPai2: [] },
          filho2: { copiado: c2.slice(), ordemPai1: [] }
        }
      };
    }

    const cortes = sortearCortes(n, rng);
    const i = cortes[0];
    const j = cortes[1];

    const r1 = construirFilhoOX(c1, c2, cortes);
    const r2 = construirFilhoOX(c2, c1, cortes);

    // Mapa: segmento herdado do pai do segmento; restante, do doador.
    const mapa1 = [];
    const mapa2 = [];
    for (let k = 0; k < n; k++) {
      mapa1.push(k >= i && k <= j ? 'P1' : 'P2');
      mapa2.push(k >= i && k <= j ? 'P2' : 'P1');
    }

    const temAfinidades = Array.isArray(tabela);
    return {
      pai1: c1,
      pai2: c2,
      cortes: [i, j],
      filhos: [
        {
          cromossomo: r1.filho,
          fitness: temAfinidades ? fitness(r1.filho, tabela) : null,
          mapa: mapa1
        },
        {
          cromossomo: r2.filho,
          fitness: temAfinidades ? fitness(r2.filho, tabela) : null,
          mapa: mapa2
        }
      ],
      preenchimento: {
        filho1: { copiado: r1.copiado, ordemPai2: r1.ordem },
        filho2: { copiado: r2.copiado, ordemPai1: r2.ordem }
      }
    };
  }

  // ------------------------------------------------------------
  // 3.4 Mutação por troca de posições
  // ------------------------------------------------------------

  // Troca dois genes de posição. Não calcula fitness (quem chama calcula).
  function mutacaoTroca(cromossomo, rng, posA, posB) {
    const n = cromossomo.length;
    const antes = cromossomo.slice();
    if (n < 2) {
      return { antes, depois: antes.slice(), posA: 0, posB: 0 };
    }

    let a = Number.isInteger(posA) && posA >= 0 && posA < n ? posA : null;
    let b = Number.isInteger(posB) && posB >= 0 && posB < n ? posB : null;

    // Posições ausentes/ inválidas/ iguais: sorteia duas distintas.
    if (a === null || b === null || a === b) {
      a = Math.floor(rng() * n);
      b = Math.floor(rng() * n);
      while (b === a) b = Math.floor(rng() * n);
    }

    const depois = antes.slice();
    const tmp = depois[a];
    depois[a] = depois[b];
    depois[b] = tmp;
    return { antes, depois, posA: a, posB: b };
  }

  // ------------------------------------------------------------
  // 3.5 Substituição / nova geração
  // ------------------------------------------------------------

  function novaPopulacao(config) {
    const cfg = config || {};
    const populacaoAntiga = Array.isArray(cfg.populacao) ? cfg.populacao : [];
    const filhosRecebidos = Array.isArray(cfg.filhos) ? cfg.filhos : [];
    const afinidades = Array.isArray(cfg.afinidades) ? cfg.afinidades : [];
    const alvo = Math.max(0, Math.floor(cfg.tamanho != null ? cfg.tamanho : populacaoAntiga.length));
    const n = Math.max(0, Math.floor(cfg.nConvidados != null ? cfg.nConvidados : afinidades.length));
    const qtdElite = Math.max(0, Math.floor(cfg.elitismo != null ? cfg.elitismo : 0));
    const rng = typeof cfg.rng === 'function' ? cfg.rng : criarRng(0);

    // Ordena a população antiga por fitness desc (cópia).
    const antiga = populacaoAntiga.map(function (ind) {
      return normalizarIndividuo(ind, afinidades);
    });
    const ordenada = antiga.slice().sort(function (a, b) {
      return b.fitness - a.fitness;
    });

    // Elite: cópia dos melhores, limitada pelo tamanho.
    const elite = ordenada.slice(0, Math.min(qtdElite, alvo)).map(function (ind) {
      return Object.assign({}, ind, {
        cromossomo: ind.cromossomo.slice(),
        origem: 'elite'
      });
    });

    // Monta a nova geração sem duplicar cromossomos (mantém a 1ª ocorrência).
    const nova = [];
    const vistos = new Set();
    function adicionar(individuo, origem, extras) {
      if (nova.length >= alvo) return false;
      const k = chave(individuo.cromossomo);
      if (vistos.has(k)) return false;
      vistos.add(k);
      nova.push(Object.assign({}, individuo, extras || {}, {
        cromossomo: individuo.cromossomo.slice(),
        origem
      }));
      return true;
    }

    // 1) Elite, na ordem em que já estava ordenada.
    for (let i = 0; i < elite.length; i++) {
      adicionar(elite[i], 'elite');
    }

    // 2) Filhos, na ordem recebida (preserva a marca "mutado").
    for (let i = 0; i < filhosRecebidos.length; i++) {
      if (nova.length >= alvo) break;
      const f = normalizarIndividuo(filhosRecebidos[i], afinidades);
      const extras = {};
      if (filhosRecebidos[i].mutado !== undefined) extras.mutado = filhosRecebidos[i].mutado;
      adicionar(f, 'filho', extras);
    }

    // 3) Remanescentes: melhores da população antiga ainda não usados.
    for (let i = 0; i < ordenada.length && nova.length < alvo; i++) {
      adicionar(ordenada[i], 'remanescente');
    }

    // 4) Imigrantes aleatórios únicos, se ainda faltar gente.
    const base = [];
    for (let i = 0; i < n; i++) base.push(i);
    const maxTentativas = Math.max(100, alvo * 40);
    let tentativas = 0;
    while (nova.length < alvo && tentativas < maxTentativas) {
      tentativas++;
      const cromossomo = embaralhar(base, rng);
      adicionar(criarIndividuo(cromossomo, afinidades), 'imigrante');
    }

    // Fallback determinístico: permutações lexicográficas ainda não usadas.
    if (nova.length < alvo) {
      const perm = base.slice();
      let restantes = 100000;
      do {
        restantes--;
        if (!vistos.has(chave(perm))) {
          adicionar(criarIndividuo(perm, afinidades), 'imigrante');
        }
        if (nova.length >= alvo) break;
      } while (restantes > 0 && proximaPermutacao(perm));
    }

    // Último recurso (espaço de permutações esgotado): duplica para
    // garantir exatamente o tamanho pedido.
    while (nova.length < alvo) {
      const cromossomo = embaralhar(base, rng);
      nova.push({
        cromossomo,
        fitness: fitness(cromossomo, afinidades),
        origem: 'imigrante'
      });
    }

    // Ordena a nova população por fitness desc.
    nova.sort(function (a, b) {
      return b.fitness - a.fitness;
    });

    // Eliminados: antigos cujo cromossomo não sobreviveu.
    const chavesFinais = new Set(nova.map(function (ind) { return chave(ind.cromossomo); }));
    const eliminados = antiga
      .filter(function (ind) { return !chavesFinais.has(chave(ind.cromossomo)); })
      .map(function (ind) {
        return { cromossomo: ind.cromossomo.slice(), fitness: ind.fitness };
      });

    // Resumo da nova população.
    const fitnessFinal = nova.map(function (ind) { return ind.fitness; });
    const resumo = {
      melhor: fitnessFinal.length ? Math.max.apply(null, fitnessFinal) : 0,
      media: fitnessFinal.length
        ? fitnessFinal.reduce(function (s, v) { return s + v; }, 0) / fitnessFinal.length
        : 0,
      pior: fitnessFinal.length ? Math.min.apply(null, fitnessFinal) : 0
    };

    return {
      populacao: nova,
      elite: elite.filter(function (ind) { return chavesFinais.has(chave(ind.cromossomo)); }),
      filhos: nova.filter(function (ind) { return ind.origem === 'filho'; }),
      remanescentes: nova.filter(function (ind) { return ind.origem === 'remanescente'; }),
      imigrantes: nova.filter(function (ind) { return ind.origem === 'imigrante'; }),
      eliminados,
      resumo
    };
  }

  // ------------------------------------------------------------
  // 3.6 Simulação completa
  // ------------------------------------------------------------

  function estatisticas(geracao, populacao) {
    if (populacao.length === 0) {
      return { geracao, melhor: 0, media: 0, pior: 0 };
    }
    let melhor = -Infinity;
    let pior = Infinity;
    let soma = 0;
    for (let i = 0; i < populacao.length; i++) {
      const v = populacao[i].fitness;
      if (v > melhor) melhor = v;
      if (v < pior) pior = v;
      soma += v;
    }
    return { geracao, melhor, media: soma / populacao.length, pior };
  }

  function simular(config) {
    const cfg = config || {};
    const afinidades = Array.isArray(cfg.afinidades) ? cfg.afinidades : [];
    const nConvidados = Math.max(
      0,
      Math.floor(cfg.nConvidados != null ? cfg.nConvidados : afinidades.length)
    );
    const tamanhoPopulacao = Math.max(
      1,
      Math.floor(cfg.tamanhoPopulacao != null ? cfg.tamanhoPopulacao : 10)
    );
    const geracoes = Math.max(1, Math.floor(cfg.geracoes != null ? cfg.geracoes : 25));
    const taxaMutacao = cfg.taxaMutacao != null ? cfg.taxaMutacao : 0.15;
    const tamanhoTorneio = Math.max(
      1,
      Math.floor(cfg.tamanhoTorneio != null ? cfg.tamanhoTorneio : 3)
    );
    const elitismo = Math.max(0, Math.floor(cfg.elitismo != null ? cfg.elitismo : 2));
    const semente = cfg.semente != null ? cfg.semente : 2026;
    const paisPorGeracao = Math.max(
      0,
      Math.floor(cfg.paisPorGeracao != null ? cfg.paisPorGeracao : 4)
    );

    const rng = criarRng(semente);

    // Geração 1: população inicial já avaliada.
    let populacao = gerarPopulacao(tamanhoPopulacao, nConvidados, afinidades, rng);
    const historico = [estatisticas(1, populacao)];

    // Melhor global: empate mantém a primeira geração em que apareceu.
    let melhorInicial = populacao.length ? populacao[0] : null;
    for (let i = 1; i < populacao.length; i++) {
      if (populacao[i].fitness > melhorInicial.fitness) melhorInicial = populacao[i];
    }
    let melhorGlobal = {
      cromossomo: melhorInicial ? melhorInicial.cromossomo.slice() : [],
      fitness: melhorInicial ? melhorInicial.fitness : 0,
      geracao: 1
    };

    // Laço evolutivo: seleção -> cruzamento -> mutação -> substituição.
    for (let g = 2; g <= geracoes; g++) {
      const selecao = selecionar(populacao, paisPorGeracao, tamanhoTorneio, rng);
      const pais = selecao.selecionados.map(function (s) {
        return s.individuo.cromossomo;
      });

      const filhos = [];
      for (let p = 0; p + 1 < pais.length; p += 2) {
        const ox = cruzamentoOX(pais[p], pais[p + 1], rng, afinidades);
        filhos.push(ox.filhos[0], ox.filhos[1]);
      }

      // Mutação: cada filho com probabilidade taxaMutacao.
      let algumMutou = false;
      for (let f = 0; f < filhos.length; f++) {
        if (rng() < taxaMutacao) {
          const m = mutacaoTroca(filhos[f].cromossomo, rng);
          filhos[f].cromossomo = m.depois;
          filhos[f].fitness = fitness(m.depois, afinidades);
          filhos[f].mutado = true;
          filhos[f].posicoesMutadas = [m.posA, m.posB];
          algumMutou = true;
        }
      }

      // Garante ao menos uma mutação por geração (diversidade).
      if (!algumMutou && filhos.length > 0) {
        const idx = Math.floor(rng() * filhos.length);
        const m = mutacaoTroca(filhos[idx].cromossomo, rng);
        filhos[idx].cromossomo = m.depois;
        filhos[idx].fitness = fitness(m.depois, afinidades);
        filhos[idx].mutado = true;
        filhos[idx].posicoesMutadas = [m.posA, m.posB];
      }

      const nova = novaPopulacao({
        populacao,
        filhos,
        tamanho: tamanhoPopulacao,
        elitismo,
        nConvidados,
        afinidades,
        rng
      });

      populacao = nova.populacao;
      historico.push(estatisticas(g, populacao));

      if (populacao.length && populacao[0].fitness > melhorGlobal.fitness) {
        melhorGlobal = {
          cromossomo: populacao[0].cromossomo.slice(),
          fitness: populacao[0].fitness,
          geracao: g
        };
      }
    }

    return {
      historico,
      melhorGlobal,
      populacaoFinal: populacao,
      geracaoFinal: geracoes
    };
  }

  // API pública do motor.
  return {
    criarRng,
    embaralhar,
    fitness,
    avaliar,
    criarIndividuo,
    gerarPopulacao,
    otimoForcaBruta,
    torneio,
    selecionar,
    cruzamentoOX,
    mutacaoTroca,
    novaPopulacao,
    simular
  };
})();
