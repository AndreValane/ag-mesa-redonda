/* ============================================================
 * dados.js — Convidados e tabela de afinidades do problema
 * ------------------------------------------------------------
 * Problema: organizar 8 convidados em uma mesa redonda de modo
 * que vizinhos tenham a maior afinidade possível.
 *
 * A matriz é simétrica, com diagonal 0, valores de -5 a +5.
 * O melhor arranjo possível (força bruta) vale 33 e é único a
 * menos de rotação e de inversão do sentido da mesa.
 * ============================================================ */
var DADOS = (() => {
  'use strict';

  const convidados = [
    { id: 0, nome: 'Ana',      cor: '#2f7d6b' },
    { id: 1, nome: 'Bruno',    cor: '#3d6ea8' },
    { id: 2, nome: 'Carla',    cor: '#b5544a' },
    { id: 3, nome: 'Diego',    cor: '#8a6bbf' },
    { id: 4, nome: 'Elisa',    cor: '#b9822a' },
    { id: 5, nome: 'Felipe',   cor: '#4f8a3d' },
    { id: 6, nome: 'Gabriela', cor: '#b8557f' },
    { id: 7, nome: 'Henrique', cor: '#52687a' }
  ];

  // afinidades[a][b] = quanto o convidado a gosta de sentar ao lado de b
  const afinidades = [
    [ 0, -3,  0,  4, -5,  5,  0, -3], // Ana
    [-3,  0, -3,  0,  4, -5,  5,  0], // Bruno
    [ 0, -3,  0, -2,  0,  4, -5,  3], // Carla
    [ 4,  0, -2,  0, -3,  1,  3, -5], // Diego
    [-5,  4,  0, -3,  0, -2,  1,  5], // Elisa
    [ 5, -5,  4,  1, -2,  0, -3,  1], // Felipe
    [ 0,  5, -5,  3,  1, -3,  0, -3], // Gabriela
    [-3,  0,  3, -5,  5,  1, -3,  0]  // Henrique
  ];

  // Melhor solução encontrada por força bruta (5.040 ordens circulares)
  const otimo = {
    fitness: 33,
    // Ana - Felipe - Carla - Henrique - Elisa - Bruno - Gabriela - Diego
    ordem: [0, 5, 2, 7, 4, 1, 6, 3],
    // A mesma mesa no sentido inverso
    ordemInversa: [0, 3, 6, 1, 4, 7, 2, 5]
  };

  const nomes = convidados.map(c => c.nome);

  return {
    titulo: 'Organização de convidados em uma mesa redonda',
    disciplina: 'TPA — Técnicas de Programação Avançadas',
    autores: ['André Mendonça Valane', 'Marcos Lopes Ribeiro'],
    convidados,
    nomes,
    afinidades,
    otimo,
    /** Afinidade entre dois convidados (ids). */
    afinidade(a, b) {
      return afinidades[a][b];
    },
    /** Nome do convidado pelo id. */
    nome(id) {
      return convidados[id].nome;
    },
    /** Cor do convidado pelo id. */
    cor(id) {
      return convidados[id].cor;
    }
  };
})();
