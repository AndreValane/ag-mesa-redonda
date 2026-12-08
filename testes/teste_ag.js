/* ============================================================
 * teste_ag.js — Testes do motor genético (Node puro, sem deps)
 * Execute com: node testes/teste_ag.js
 * ============================================================ */
'use strict';

const assert = require('assert');
const fs = require('fs');
const path = require('path');
const vm = require('vm');

const raiz = path.resolve(__dirname, '..');
const caminhoDados = path.join(raiz, 'js', 'dados.js');
const caminhoAg = path.join(raiz, 'js', 'ag.js');
const fonteAg = fs.readFileSync(caminhoAg, 'utf8');

// Os arquivos declaram `var DADOS` / `var AG`; no contexto global do Node
// isso os expõe em globalThis (mesmo esquema usado no navegador).
vm.runInThisContext(fs.readFileSync(caminhoDados, 'utf8'), { filename: 'dados.js' });
vm.runInThisContext(fonteAg, { filename: 'ag.js' });

const AG = globalThis.AG;
const DADOS = globalThis.DADOS;
const AF = DADOS.afinidades;
const N = AF.length;

// ------------------------------------------------------------
// Infraestrutura mínima de testes
// ------------------------------------------------------------
let totalTestes = 0;
const falhas = [];

function teste(nome, fn) {
  totalTestes++;
  try {
    fn();
    console.log('OK  ' + nome);
  } catch (erro) {
    falhas.push({ nome, erro });
    console.log('FALHOU  ' + nome);
    console.log('      ' + (erro && erro.message ? erro.message.split('\n')[0] : erro));
  }
}

function ehPermissao(cromossomo, n) {
  if (!Array.isArray(cromossomo) || cromossomo.length !== n) return false;
  const vistos = new Set();
  for (let i = 0; i < cromossomo.length; i++) {
    const g = cromossomo[i];
    if (!Number.isInteger(g) || g < 0 || g >= n || vistos.has(g)) return false;
    vistos.add(g);
  }
  return true;
}

function somaManual(cromossomo) {
  let total = 0;
  for (let i = 0; i < cromossomo.length; i++) {
    total += AF[cromossomo[i]][cromossomo[(i + 1) % cromossomo.length]];
  }
  return total;
}

function fitnessManualSeteArestas(cromossomo) {
  let total = 0;
  for (let i = 0; i + 1 < cromossomo.length; i++) {
    total += AF[cromossomo[i]][cromossomo[i + 1]];
  }
  return total;
}

function chave(c) {
  return c.join(',');
}

function copiaProfunda(valor) {
  return JSON.parse(JSON.stringify(valor));
}

// ------------------------------------------------------------
// 1. Utilidades: RNG, embaralhar, fitness, avaliar
// ------------------------------------------------------------
teste('1. criarRng é determinístico e devolve valores em [0,1)', () => {
  const r1 = AG.criarRng(2026);
  const r2 = AG.criarRng(2026);
  for (let i = 0; i < 2000; i++) {
    const a = r1();
    const b = r2();
    assert.strictEqual(a, b, 'mesma semente deve gerar a mesma sequência');
    assert.ok(a >= 0 && a < 1, 'valor fora de [0,1): ' + a);
  }
  const r3 = AG.criarRng(7);
  assert.notStrictEqual(AG.criarRng(2026)(), r3(), 'sementes diferentes devem divergir');
});

teste('1. embaralhar não muta a entrada e devolve permutação', () => {
  const original = [0, 1, 2, 3, 4, 5, 6, 7];
  const copia = original.slice();
  const rng = AG.criarRng(11);
  const resultado = AG.embaralhar(original, rng);
  assert.deepStrictEqual(original, copia, 'entrada foi mutada');
  assert.notStrictEqual(resultado, original, 'deve ser um novo array');
  assert.ok(ehPermissao(resultado, 8), 'resultado não é permutação');
});

teste('1. fitness da ordem ótima = 33, incluindo aresta circular', () => {
  const otima = [0, 5, 2, 7, 4, 1, 6, 3];
  assert.strictEqual(AG.fitness(otima, AF), 33);
  assert.strictEqual(AG.fitness(DADOS.otimo.ordemInversa, AF), 33);
  assert.strictEqual(AG.fitness(otima, AF), somaManual(otima));

  const outra = [3, 1, 5, 2, 4, 0, 7, 6];
  const semUltimaAresta = fitnessManualSeteArestas(outra);
  assert.strictEqual(AG.fitness(outra, AF), semUltimaAresta + AF[6][outra[0]]);
  assert.strictEqual(AG.fitness(outra, AF), somaManual(outra));
  assert.strictEqual(AG.fitness([], AF), 0);
});

teste('2. avaliar devolve n pares e total igual a fitness', () => {
  assert.strictEqual(N, 8);
  const ordem = [4, 2, 0, 6, 1, 7, 3, 5];
  const avaliacao = AG.avaliar(ordem, AF);
  assert.strictEqual(avaliacao.pares.length, N, 'quantidade de pares');
  assert.strictEqual(avaliacao.total, AG.fitness(ordem, AF));
  let soma = 0;
  for (let i = 0; i < N; i++) {
    const par = avaliacao.pares[i];
    assert.strictEqual(par.indice, i);
    assert.strictEqual(par.a, ordem[i]);
    assert.strictEqual(par.b, ordem[(i + 1) % N]);
    assert.strictEqual(par.valor, AF[par.a][par.b]);
    soma += par.valor;
  }
  assert.strictEqual(soma, avaliacao.total, 'soma dos pares deve fechar o total');
  // A última aresta fecha o círculo.
  const ultimo = avaliacao.pares[N - 1];
  assert.strictEqual(ultimo.a, ordem[N - 1]);
  assert.strictEqual(ultimo.b, ordem[0]);
});

teste('2. criarIndividuo copia o cromossomo e calcula fitness', () => {
  const original = [0, 5, 2, 7, 4, 1, 6, 3];
  const antes = original.slice();
  const ind = AG.criarIndividuo(original, AF);
  assert.deepStrictEqual(original, antes, 'entrada mutada');
  assert.strictEqual(ind.fitness, 33);
  assert.notStrictEqual(ind.cromossomo, original);
  ind.cromossomo[0] = 7;
  assert.deepStrictEqual(original, antes, 'alterar o indivíduo não deve afetar a entrada');
});

// ------------------------------------------------------------
// 3. População inicial
// ------------------------------------------------------------
teste('4. gerarPopulacao: tamanho, permutações válidas e sem duplicatas', () => {
  const rng = AG.criarRng(123);
  const pop = AG.gerarPopulacao(10, 8, AF, rng);
  assert.strictEqual(pop.length, 10);
  const vistos = new Set();
  for (const ind of pop) {
    assert.ok(ehPermissao(ind.cromossomo, 8), 'cromossomo inválido');
    assert.strictEqual(ind.fitness, AG.fitness(ind.cromossomo, AF));
    const k = chave(ind.cromossomo);
    assert.ok(!vistos.has(k), 'cromossomo duplicado: ' + k);
    vistos.add(k);
  }
});

teste('4. gerarPopulacao: fallback quando o espaço de permutações é pequeno', () => {
  const rng = AG.criarRng(5);
  const pop = AG.gerarPopulacao(5, 2, [[0, 1], [1, 0]], rng);
  assert.strictEqual(pop.length, 5);
  // Só existem 2 permutações únicas; as duas primeiras devem ser distintas.
  assert.notStrictEqual(chave(pop[0].cromossomo), chave(pop[1].cromossomo));
  assert.strictEqual(AG.gerarPopulacao(0, 8, AF, rng).length, 0);
});

// ------------------------------------------------------------
// 4. Força bruta
// ------------------------------------------------------------
teste('3. otimoForcaBruta: 33, 5040 avaliações e ordens válidas', () => {
  const resultado = AG.otimoForcaBruta(AF);
  assert.strictEqual(resultado.fitness, 33);
  assert.strictEqual(resultado.totalAvaliado, 5040);
  assert.ok(resultado.ordens.length >= 1);
  const chaves = new Set();
  for (const ordem of resultado.ordens) {
    assert.ok(ehPermissao(ordem, N), 'ordem não é permutação');
    assert.strictEqual(ordem[0], 0, 'convidado 0 deve ficar fixo na posição 0');
    assert.strictEqual(AG.fitness(ordem, AF), 33);
    chaves.add(chave(ordem));
  }
  assert.strictEqual(chaves.size, resultado.ordens.length, 'ordens repetidas');
  assert.ok(chaves.has('0,5,2,7,4,1,6,3'));
  assert.ok(chaves.has('0,3,6,1,4,7,2,5'));
});

// ------------------------------------------------------------
// 5. Seleção por torneio
// ------------------------------------------------------------
teste('5. torneio: participantes distintos e vencedor de maior fitness', () => {
  const pop = AG.gerarPopulacao(10, 8, AF, AG.criarRng(77));
  const rng = AG.criarRng(9);
  for (let r = 0; r < 500; r++) {
    const t = AG.torneio(pop, 3, rng);
    assert.strictEqual(t.participantes.length, 3);
    assert.strictEqual(new Set(t.participantes).size, 3, 'participantes repetidos');
    assert.ok(t.vencedor >= 0 && t.vencedor < pop.length);
    assert.ok(t.participantes.indexOf(t.vencedor) !== -1, 'vencedor fora do torneio');
    const melhor = Math.max.apply(null, t.participantes.map((i) => pop[i].fitness));
    assert.strictEqual(pop[t.vencedor].fitness, melhor);
  }
});

teste('5. torneio: tamanho maior que a população e população vazia', () => {
  const pop = AG.gerarPopulacao(4, 8, AF, AG.criarRng(3));
  const t = AG.torneio(pop, 10, AG.criarRng(4));
  assert.strictEqual(t.participantes.length, 4);
  assert.strictEqual(new Set(t.participantes).size, 4);
  assert.ok(t.participantes.indexOf(t.vencedor) !== -1);

  const vazio = AG.torneio([], 3, AG.criarRng(1));
  assert.deepStrictEqual(vazio.participantes, []);
  assert.strictEqual(vazio.vencedor, -1);
});

// ------------------------------------------------------------
// 6. Selecionar
// ------------------------------------------------------------
teste('6. selecionar: 4 pais distintos e torneios registrados', () => {
  const pop = AG.gerarPopulacao(10, 8, AF, AG.criarRng(2024));
  const rng = AG.criarRng(55);
  const resultado = AG.selecionar(pop, 4, 3, rng);
  assert.strictEqual(resultado.selecionados.length, 4);
  const indices = resultado.selecionados.map((s) => s.indice);
  assert.strictEqual(new Set(indices).size, 4, 'selecionados repetidos');
  assert.ok(resultado.torneios.length >= 4, 'poucos torneios registrados');
  for (const t of resultado.torneios) {
    assert.strictEqual(t.participantes.length, 3);
    assert.strictEqual(new Set(t.participantes.map((p) => p.indice)).size, 3);
    assert.ok(t.participantes.some((p) => p.indice === t.vencedor.indice));
    const melhor = Math.max.apply(null, t.participantes.map((p) => p.fitness));
    assert.strictEqual(t.vencedor.fitness, melhor);
  }
  // Indivíduos retornados são cópias (não compartilham o cromossomo).
  for (const sel of resultado.selecionados) {
    assert.notStrictEqual(sel.individuo.cromossomo, pop[sel.indice].cromossomo);
  }
});

teste('6. selecionar: quantidade maior que a população não quebra', () => {
  const pop = AG.gerarPopulacao(3, 8, AF, AG.criarRng(6));
  const r = AG.selecionar(pop, 5, 2, AG.criarRng(7));
  assert.strictEqual(r.selecionados.length, 5);
  const unicos = new Set(r.selecionados.slice(0, 3).map((s) => s.indice));
  assert.strictEqual(unicos.size, 3, 'os 3 primeiros devem ser distintos');
});

// ------------------------------------------------------------
// 7. Cruzamento OX
// ------------------------------------------------------------
teste('7. cruzamentoOX: 200 sorteios com cortes e filhos válidos', () => {
  const rng = AG.criarRng(2025);
  const base = [0, 1, 2, 3, 4, 5, 6, 7];
  for (let r = 0; r < 200; r++) {
    const pai1 = AG.embaralhar(base, rng);
    const pai2 = AG.embaralhar(base, rng);
    const antesPai1 = pai1.slice();
    const antesPai2 = pai2.slice();
    const res = AG.cruzamentoOX(pai1, pai2, rng, AF);

    // Cortes válidos.
    const [i, j] = res.cortes;
    assert.ok(Number.isInteger(i) && Number.isInteger(j));
    assert.ok(i >= 0 && i < j && j <= 7, 'cortes fora de ordem');
    assert.ok(j - i <= 6, 'segmento não pode ser a permutação inteira');

    // Entradas não mutadas.
    assert.deepStrictEqual(pai1, antesPai1);
    assert.deepStrictEqual(pai2, antesPai2);

    // Filhos válidos e avaliados.
    assert.strictEqual(res.filhos.length, 2);
    for (const filho of res.filhos) {
      assert.ok(ehPermissao(filho.cromossomo, 8), 'filho não é permutação');
      assert.strictEqual(filho.fitness, AG.fitness(filho.cromossomo, AF));
    }

    // Segmento copiado do pai correspondente.
    const filho1 = res.filhos[0];
    const filho2 = res.filhos[1];
    for (let k = i; k <= j; k++) {
      assert.strictEqual(filho1.cromossomo[k], pai1[k]);
      assert.strictEqual(filho2.cromossomo[k], pai2[k]);
    }

    // Mapas coerentes com o segmento.
    assert.strictEqual(filho1.mapa.length, 8);
    assert.strictEqual(filho2.mapa.length, 8);
    for (let k = 0; k < 8; k++) {
      const dentro = k >= i && k <= j;
      assert.strictEqual(filho1.mapa[k], dentro ? 'P1' : 'P2');
      assert.strictEqual(filho2.mapa[k], dentro ? 'P2' : 'P1');
    }

    // Ordem de preenchimento: genes do doador a partir de j+1, sem os do
    // segmento, na ordem circular.
    const esperado1 = [];
    const noSeg1 = new Set(pai1.slice(i, j + 1));
    for (let passo = 0; passo < 8; passo++) {
      const g = pai2[(j + 1 + passo) % 8];
      if (!noSeg1.has(g) && esperado1.indexOf(g) === -1) esperado1.push(g);
    }
    assert.deepStrictEqual(res.preenchimento.filho1.copiado, pai1.slice(i, j + 1));
    assert.deepStrictEqual(res.preenchimento.filho1.ordemPai2, esperado1);

    const esperado2 = [];
    const noSeg2 = new Set(pai2.slice(i, j + 1));
    for (let passo = 0; passo < 8; passo++) {
      const g = pai1[(j + 1 + passo) % 8];
      if (!noSeg2.has(g) && esperado2.indexOf(g) === -1) esperado2.push(g);
    }
    assert.deepStrictEqual(res.preenchimento.filho2.copiado, pai2.slice(i, j + 1));
    assert.deepStrictEqual(res.preenchimento.filho2.ordemPai1, esperado2);
  }
});

teste('7. cruzamentoOX: pais pequenos/inválidos não quebram', () => {
  const r = AG.cruzamentoOX([0, 1], [1, 0], AG.criarRng(1), [[0, 1], [1, 0]]);
  assert.strictEqual(r.filhos.length, 2);
  assert.ok(ehPermissao(r.filhos[0].cromossomo, 2));
  assert.ok(ehPermissao(r.filhos[1].cromossomo, 2));
});

teste('7. cruzamentoOX: chamada de 3 argumentos avalia com DADOS', () => {
  const rng = AG.criarRng(99);
  const pai1 = AG.embaralhar([0, 1, 2, 3, 4, 5, 6, 7], rng);
  const pai2 = AG.embaralhar([0, 1, 2, 3, 4, 5, 6, 7], rng);
  const r = AG.cruzamentoOX(pai1, pai2, rng);
  for (const filho of r.filhos) {
    assert.strictEqual(typeof filho.fitness, 'number');
    assert.strictEqual(filho.fitness, AG.fitness(filho.cromossomo, AF));
  }
});

// ------------------------------------------------------------
// 8. Mutação
// ------------------------------------------------------------
teste('8. mutacaoTroca: multiconjunto preservado e duas posições trocadas', () => {
  const rng = AG.criarRng(88);
  const base = [0, 1, 2, 3, 4, 5, 6, 7];
  for (let r = 0; r < 200; r++) {
    const original = AG.embaralhar(base, rng);
    const copia = original.slice();
    const m = AG.mutacaoTroca(original, rng);
    assert.deepStrictEqual(original, copia, 'entrada mutada');
    assert.notStrictEqual(m.antes, original);
    assert.notStrictEqual(m.depois, m.antes);
    assert.ok(ehPermissao(m.depois, 8));
    assert.ok(m.posA !== m.posB);
    assert.ok(m.posA >= 0 && m.posA < 8 && m.posB >= 0 && m.posB < 8);
    const diferentes = [];
    for (let k = 0; k < 8; k++) {
      if (m.antes[k] !== m.depois[k]) diferentes.push(k);
    }
    assert.strictEqual(diferentes.length, 2);
    assert.deepStrictEqual(diferentes.sort((a, b) => a - b), [m.posA, m.posB].sort((a, b) => a - b));
    assert.strictEqual(m.antes[m.posA], m.depois[m.posB]);
    assert.strictEqual(m.antes[m.posB], m.depois[m.posA]);
    assert.deepStrictEqual(m.antes.slice().sort(), m.depois.slice().sort());
  }
});

teste('8. mutacaoTroca: posições explícitas e inválidas', () => {
  const m = AG.mutacaoTroca([0, 1, 2, 3], AG.criarRng(1), 1, 3);
  assert.strictEqual(m.posA, 1);
  assert.strictEqual(m.posB, 3);
  assert.deepStrictEqual(m.depois, [0, 3, 2, 1]);

  // Posições iguais/fora do intervalo devem ser corrigidas por sorteio.
  const inv = AG.mutacaoTroca([0, 1, 2, 3], AG.criarRng(2), 2, 2);
  assert.ok(inv.posA !== inv.posB);
  const fora = AG.mutacaoTroca([0, 1, 2, 3], AG.criarRng(3), -1, 99);
  assert.ok(fora.posA >= 0 && fora.posA < 4 && fora.posB >= 0 && fora.posB < 4);
  assert.ok(ehPermissao(fora.depois, 4));

  // Caso degenerado de 1 gene.
  const um = AG.mutacaoTroca([0], AG.criarRng(4));
  assert.deepStrictEqual(um.depois, [0]);
});

// ------------------------------------------------------------
// 9. Nova população
// ------------------------------------------------------------
teste('9. novaPopulacao: tamanho, ordem, elite, dedupe e eliminados', () => {
  const rng = AG.criarRng(4321);
  const pop = AG.gerarPopulacao(10, 8, AF, rng);
  const filhos = AG.gerarPopulacao(8, 8, AF, rng);
  filhos[0].mutado = true;
  const popAntes = copiaProfunda(pop);
  const filhosAntes = copiaProfunda(filhos);

  const res = AG.novaPopulacao({
    populacao: pop,
    filhos,
    tamanho: 10,
    elitismo: 2,
    nConvidados: 8,
    afinidades: AF,
    rng
  });

  // Entradas intactas.
  assert.deepStrictEqual(pop, popAntes, 'população de entrada mutada');
  assert.deepStrictEqual(filhos, filhosAntes, 'filhos de entrada mutados');

  assert.strictEqual(res.populacao.length, 10);

  // Ordenação descendente.
  for (let i = 1; i < res.populacao.length; i++) {
    assert.ok(res.populacao[i - 1].fitness >= res.populacao[i].fitness, 'não está ordenada');
  }

  // Sem duplicatas e cromossomos válidos.
  const chavesNovas = new Set();
  for (const ind of res.populacao) {
    assert.ok(ehPermissao(ind.cromossomo, 8));
    const k = chave(ind.cromossomo);
    assert.ok(!chavesNovas.has(k), 'cromossomo duplicado na nova população');
    chavesNovas.add(k);
    assert.ok(['elite', 'filho', 'remanescente', 'imigrante'].indexOf(ind.origem) !== -1);
    assert.strictEqual(ind.fitness, AG.fitness(ind.cromossomo, AF));
  }

  // Elite preservada (os 2 melhores da população antiga).
  const melhoresAntigos = pop
    .slice()
    .sort((a, b) => b.fitness - a.fitness)
    .slice(0, 2);
  for (const elite of melhoresAntigos) {
    assert.ok(chavesNovas.has(chave(elite.cromossomo)), 'elite perdida: ' + chave(elite.cromossomo));
  }

  // Eliminados = antigos que não sobreviveram (com fitness).
  const chavesEliminadas = new Set(res.eliminados.map((e) => chave(e.cromossomo)));
  for (const antigo of pop) {
    const sobreviveu = chavesNovas.has(chave(antigo.cromossomo));
    assert.strictEqual(
      chavesEliminadas.has(chave(antigo.cromossomo)),
      !sobreviveu,
      'eliminados inconsistentes para ' + chave(antigo.cromossomo)
    );
  }
  for (const e of res.eliminados) {
    assert.ok(typeof e.fitness === 'number');
  }

  // Resumo coerente com a população final.
  const fitnessFinais = res.populacao.map((i) => i.fitness);
  assert.strictEqual(res.resumo.melhor, Math.max.apply(null, fitnessFinais));
  assert.strictEqual(res.resumo.pior, Math.min.apply(null, fitnessFinais));

  // A marca "mutado" do primeiro filho deve sobreviver se ele entrou.
  const mutadoNaNova = res.populacao.filter((i) => i.mutado === true);
  if (chavesNovas.has(chave(filhos[0].cromossomo))) {
    assert.ok(mutadoNaNova.length >= 1, 'propriedade mutado não preservada');
  }
});

teste('9. novaPopulacao: elitismo >= tamanho e população vazia', () => {
  const rng = AG.criarRng(31);
  const pop = AG.gerarPopulacao(10, 8, AF, rng);
  const filhos = AG.gerarPopulacao(4, 8, AF, rng);
  const cheio = AG.novaPopulacao({
    populacao: pop,
    filhos,
    tamanho: 10,
    elitismo: 10,
    nConvidados: 8,
    afinidades: AF,
    rng
  });
  assert.strictEqual(cheio.populacao.length, 10);
  for (const ind of cheio.populacao) {
    assert.strictEqual(ind.origem, 'elite');
  }

  const vazio = AG.novaPopulacao({
    populacao: [],
    filhos: [],
    tamanho: 6,
    elitismo: 2,
    nConvidados: 8,
    afinidades: AF,
    rng
  });
  assert.strictEqual(vazio.populacao.length, 6);
  assert.strictEqual(vazio.elite.length, 0);
  assert.strictEqual(new Set(vazio.populacao.map((i) => chave(i.cromossomo))).size, 6);
  for (const ind of vazio.populacao) {
    assert.strictEqual(ind.origem, 'imigrante');
    assert.ok(ehPermissao(ind.cromossomo, 8));
  }

  const zero = AG.novaPopulacao({
    populacao: pop,
    filhos,
    tamanho: 0,
    elitismo: 2,
    nConvidados: 8,
    afinidades: AF,
    rng
  });
  assert.strictEqual(zero.populacao.length, 0);
  assert.deepStrictEqual(zero.resumo, { melhor: 0, media: 0, pior: 0 });
});

// ------------------------------------------------------------
// 10. Simulação
// ------------------------------------------------------------
const configPadrao = {
  afinidades: AF,
  nConvidados: 8,
  tamanhoPopulacao: 10,
  geracoes: 25,
  taxaMutacao: 0.15,
  tamanhoTorneio: 3,
  elitismo: 2,
  semente: 2026,
  paisPorGeracao: 4
};

teste('10. simular: determinístico e histórico completo', () => {
  const a = AG.simular(configPadrao);
  const b = AG.simular(configPadrao);
  assert.deepStrictEqual(a, b, 'mesma semente deve gerar resultado idêntico');

  assert.strictEqual(a.historico.length, 25);
  a.historico.forEach((h, i) => {
    assert.strictEqual(h.geracao, i + 1);
    assert.ok(typeof h.melhor === 'number' && typeof h.media === 'number' && typeof h.pior === 'number');
    assert.ok(h.melhor >= h.media - 1e-9 && h.media >= h.pior - 1e-9);
  });

  // Melhor nunca decresce (elitismo).
  for (let i = 1; i < a.historico.length; i++) {
    assert.ok(a.historico[i].melhor >= a.historico[i - 1].melhor, 'melhor decresceu na geração ' + (i + 1));
  }

  assert.strictEqual(a.geracaoFinal, 25);
  assert.strictEqual(a.populacaoFinal.length, 10);
  assert.ok(ehPermissao(a.melhorGlobal.cromossomo, 8));
  assert.strictEqual(AG.fitness(a.melhorGlobal.cromossomo, AF), a.melhorGlobal.fitness);
  assert.ok(a.melhorGlobal.geracao >= 1 && a.melhorGlobal.geracao <= 25);

  // O melhor global aparece no histórico.
  const registro = a.historico[a.melhorGlobal.geracao - 1];
  assert.ok(registro.melhor >= a.melhorGlobal.fitness);
});

teste('10. simular: semente 2026 atinge o ótimo 33', () => {
  const resultado = AG.simular(configPadrao);
  assert.strictEqual(resultado.melhorGlobal.fitness, 33, 'melhor global = ' + resultado.melhorGlobal.fitness);
  assert.strictEqual(AG.fitness(resultado.melhorGlobal.cromossomo, AF), 33);
  assert.strictEqual(resultado.populacaoFinal[0].fitness, 33);
});

teste('10. simular: configuração curta e outra semente', () => {
  const r = AG.simular(Object.assign({}, configPadrao, { geracoes: 5, semente: 1 }));
  assert.strictEqual(r.historico.length, 5);
  assert.strictEqual(r.geracaoFinal, 5);
  const outra = AG.simular(Object.assign({}, configPadrao, { semente: 2 }));
  assert.strictEqual(outra.historico.length, 25);
});

// ------------------------------------------------------------
// 11. Validação da matriz
// ------------------------------------------------------------
teste('11. matriz de afinidades: simétrica, diagonal zero, faixa [-5,5]', () => {
  assert.strictEqual(AF.length, 8);
  for (let i = 0; i < AF.length; i++) {
    assert.strictEqual(AF[i].length, 8);
    assert.strictEqual(AF[i][i], 0, 'diagonal não é zero');
    for (let j = 0; j < AF[i].length; j++) {
      assert.strictEqual(AF[i][j], AF[j][i], 'matriz assimétrica em ' + i + ',' + j);
      assert.ok(AF[i][j] >= -5 && AF[i][j] <= 5, 'valor fora de [-5,5]');
      assert.ok(Number.isInteger(AF[i][j]));
    }
  }
});

// ------------------------------------------------------------
// Restrições de qualidade
// ------------------------------------------------------------
teste('12. motor não usa Math.random', () => {
  assert.ok(!/Math\s*\.\s*random/.test(fonteAg), 'encontrado Math.random no motor');
});

// ------------------------------------------------------------
// Resumo final
// ------------------------------------------------------------
console.log('');
if (falhas.length > 0) {
  console.log(falhas.length + ' de ' + totalTestes + ' testes falharam:');
  for (const { nome, erro } of falhas) {
    console.log(' - ' + nome);
    console.log('   ' + (erro && erro.stack ? erro.stack.split('\n').slice(0, 3).join('\n   ') : erro));
  }
  process.exit(1);
} else {
  console.log(totalTestes + ' testes, todos passaram.');
  process.exit(0);
}
