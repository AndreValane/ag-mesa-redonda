# Especificação — AG Mesa Redonda (TPA)

Documento de contrato para a construção da página. Leia inteiro antes de codar.
Trabalho em **português do Brasil**. Página didática, autocontida, sem bibliotecas
externas, funcionando por `file://` (scripts clássicos, **não** use ES modules,
`fetch`, `import` ou CDN).

## 1. Problema

8 convidados devem ser distribuídos em uma mesa redonda. Cada convidado ocupa um
único lugar. O último senta ao lado do primeiro (mesa circular). O objetivo é
maximizar a soma das afinidades entre vizinhos, segundo a matriz de
`js/dados.js` (valores de -5 a +5).

- Cromossomo: permutação dos ids dos convidados na ordem dos assentos.
  Ex.: `[3, 1, 5, 2, 4, 0, 7, 6]` significa Diego, Bruno, Felipe, Carla, Elisa,
  Ana, Henrique, Gabriela; Gabriela é vizinha de Diego.
- Fitness: `soma(afinidades[c[i]][c[(i+1) % n]])`, i = 0..n-1. Quanto maior, melhor.
- Ótimo global conhecido: **33** (força bruta), arranjo
  `[0,5,2,7,4,1,6,3]` ou sua inversão. Deve ser exibido como referência.
- Operadores escolhidos (padrões): seleção por **torneio (k=3)**, cruzamento
  **OX (Order Crossover, 2 pontos de corte)**, mutação por **troca de posições**,
  substituição **geracional com elitismo (2 indivíduos)**.

## 2. Arquivos e responsáveis

Estrutura final (não criar outros arquivos sem necessidade):

```
index.html                 (HTML + conteúdo estático)      -> UI
css/estilo.css             (todo o CSS)                    -> UI
js/dados.js                (dados do problema)             -> pronto (não alterar)
js/ag.js                   (motor genético, sem DOM)       -> ENGINE
js/visualizacao.js         (canvas/HTML de visualização)   -> VIZ
js/app.js                  (controlador/estado da página)  -> integração (orquestrador)
testes/teste_ag.js         (testes Node do motor)          -> ENGINE
README.md                  (documentação/relatório)        -> DOCS
```

Ordem de carregamento no fim do `<body>`:
`dados.js`, `ag.js`, `visualizacao.js`, `app.js`. Todos com `defer` ou no fim do
body; nunca `type="module"`.

Cada arquivo declara **um** global: `AG`, `VIS`, `APP` (e `DADOS` já existe),
usando `var NOME = (function () { ... })();` (assim os testes em Node conseguem
acessar `globalThis.NOME`). Nada de `Math.random` no motor (só `rng`) nem no app
(use o RNG do motor). Nada de `alert`/`confirm`/`prompt`.

## 3. Contrato do motor — `js/ag.js` (global `AG`)

Funções puras, sem DOM, sem estado global mutável. Entrada/saída conforme abaixo.
Indivíduo = `{ cromossomo: number[], fitness: number }` (não mutar entradas).

### 3.1 Utilidades

- `AG.criarRng(semente: number) -> () => number` — PRNG determinístico
  (mulberry32), retorna [0,1).
- `AG.embaralhar(array, rng) -> number[]` — Fisher-Yates, retorna **novo** array.
- `AG.fitness(cromossomo, afinidades) -> number` — soma circular (inclui a aresta
  último→primeiro). Não validar permutação (confiar na entrada).
- `AG.avaliar(cromossomo, afinidades) -> { total, pares }` onde
  `pares[i] = { indice:i, a:cromossomo[i], b:cromossomo[(i+1)%n], valor }`
  (n pares, aresta i = assento i → assento i+1).
- `AG.criarIndividuo(cromossomo, afinidades) -> individuo` (copia o cromossomo).
- `AG.gerarPopulacao(tamanho, nConvidados, afinidades, rng) -> individuo[]`
  — permutações aleatórias **distintas** quando possível (limite de tentativas;
  fallback determinístico se necessário).
- `AG.otimoForcaBruta(afinidades) -> { fitness, ordens: number[][], totalAvaliado }`
  — fixa o convidado 0 na posição 0 (elimina rotações), permuta os demais,
  retorna o maior fitness e todas as ordens que o atingem. Limite: n <= 9.
  Deve retornar `fitness: 33` para a matriz do projeto.

### 3.2 Seleção

- `AG.torneio(populacao, tamanhoTorneio, rng) -> { participantes, vencedor }`
  - `participantes`: array de **índices** distintos da população, tamanho
    `min(tamanhoTorneio, populacao.length)`, sorteados sem reposição.
  - `vencedor`: índice do participante com maior fitness (empate decidido pelo rng).
- `AG.selecionar(populacao, quantidade, tamanhoTorneio, rng) -> { selecionados, torneios }`
  - `selecionados`: array de `{ indice, individuo }` (cópia), tamanho `quantidade`,
    **índices distintos sempre que possível** (repetir torneios; fallback: melhores
    ainda não escolhidos).
  - `torneios`: array com o registro de cada torneio executado (inclui repetidos),
    `{ participantes: [{indice, fitness}], vencedor: {indice, fitness} }`.

### 3.3 Cruzamento OX

- `AG.cruzamentoOX(pai1, pai2, rng) -> { pai1, pai2, cortes, filhos, preenchimento }`
  - `cortes: [i, j]`, com `0 <= i < j <= n-1` e `j - i <= n-2` (segmento nunca é a
    permutação inteira).
  - Filho 1: copia `pai1[i..j]`; preenche as posições restantes, começando em
    `(j+1) % n` e andando circularmente, com os genes de `pai2` ainda não usados,
    na ordem em que aparecem a partir de `j+1`. Filho 2 é simétrico (segmento de
    `pai2`, preenchimento com `pai1`).
  - `filhos`: `[{ cromossomo, fitness, mapa }]`, onde `mapa[k]` é `'P1'` ou `'P2'`
    indicando a origem do gene na posição k (para colorir os chips).
  - `preenchimento: { filho1: { copiado, ordemPai2 }, filho2: { copiado, ordemPai1 } }`
    — `copiado` = genes do segmento; `ordemPai2`/`ordemPai1` = genes usados no
    preenchimento, na ordem de uso (para narrar o passo a passo).
  - Os filhos devem ser permutações válidas (sem repetição, sem falta).

### 3.4 Mutação

- `AG.mutacaoTroca(cromossomo, rng, posA?, posB?) -> { antes, depois, posA, posB }`
  - Troca dois genes de posição; `posA !== posB`. Se as posições não forem
    informadas, sorteia duas distintas. `antes` é cópia do original, `depois` é um
    novo array com a troca aplicada. Não calcula fitness (quem chama calcula).

### 3.5 Substituição / nova geração

- `AG.novaPopulacao({ populacao, filhos, tamanho, elitismo, nConvidados, afinidades, rng })
  -> { populacao, elite, filhos, remanescentes, imigrantes, eliminados, resumo }`
  - Ordena a população antiga por fitness desc.
  - `elite`: cópia dos `elitismo` melhores (limite: tamanho).
  - Candidatos novos: elite + `filhos` (na ordem recebida), removendo duplicatas
    por cromossomo (mantém a primeira ocorrência).
  - Preenche o restante com os melhores da população antiga ainda não usados
    (`remanescentes`), depois com imigrantes aleatórios únicos se necessário.
  - `populacao` final: exatamente `tamanho` indivíduos, ordenada por fitness desc,
    cada um com `origem: 'elite' | 'filho' | 'remanescente' | 'imigrante'`.
    Preserve a propriedade `mutado` quando vier nos filhos.
  - `eliminados`: indivíduos da população antiga cujo cromossomo não está na nova
    população (cópia com fitness).
  - `resumo`: `{ melhor, media, pior }` da nova população.

### 3.6 Simulação completa (usada nos exemplos e nos testes)

- `AG.simular(config) -> { historico, melhorGlobal, populacaoFinal, geracaoFinal }`
  - `config = { afinidades, nConvidados=8, tamanhoPopulacao=10, geracoes=25,
    taxaMutacao=0.15, tamanhoTorneio=3, elitismo=2, semente=67, paisPorGeracao=4 }`
  - Geração 1 = população inicial avaliada. Para g = 2..geracoes: seleciona
    `paisPorGeracao` pais por torneio, cruza em pares consecutivos (0×1, 2×3, ...),
    aplica mutação por troca em cada filho com probabilidade `taxaMutacao`
    (se nenhum filho mutar, force a mutação de um filho sorteado), chama
    `novaPopulacao`, incrementa a geração e registra no histórico.
  - `historico`: `[{ geracao, melhor, media, pior }]` (um item por geração,
    começando em 1).
  - `melhorGlobal`: `{ cromossomo, fitness, geracao }` (melhor de todo o histórico;
    em empate, a primeira geração em que apareceu).
  - Determinístico: mesma semente + mesma config ⇒ mesmo resultado.
  - Deve atingir 33 para a config padrão (verificar em vários seeds; se algum seed
    não atingir, tudo bem, mas o padrão 67 deve atingir).

## 4. Contrato de visualização — `js/visualizacao.js` (global `VIS`)

Sem estado global mutável; recebe dados e desenha. DPR-aware
(`devicePixelRatio`), redimensiona o canvas para o tamanho CSS antes de desenhar.
Se `clientWidth` for 0, usar fallback 480.

Marcação/estilo que a visualização gera (o CSS deve cobrir):

### `VIS.chipsCromossomo(cromossomo, opcoes) -> string` (HTML)
```
opcoes = { origens?: ('P1'|'P2'|null)[], destaque?: number[],
           compacto?: boolean, rotulo?: string }
```
Gera `<div class="chips [chips--compactos]">` com um `<span class="gene ...">` por
gene, contendo um ponto colorido (`gene__ponto`, cor do convidado) e o nome
(`gene__nome`). Classes de origem: `gene--P1`, `gene--P2`; destaque:
`gene--destaque`. Atributos `title` com "Nome (posição k)". Nunca use innerHTML
com dados não escapados — aqui os nomes são fixos, mas escape por segurança.

### `VIS.renderizarPopulacao(container, populacao, opcoes)`
```
opcoes = { statusPorIndice?: {[indice]: 'pai'|'filho'|'mutado'|'elite'|
                                        'eliminado'|'foco'|'remanescente'},
           melhorIndice?: number, aoSelecionar?: (indice:number)=>void,
           compacto?: boolean }
```
Gera linhas:
```html
<div class="pop-linha [pop-linha--pai|--filho|--mutado|--elite|--eliminado|--foco|--remanescente]">
  <span class="pop-pos">1</span>
  <div class="pop-cromo">…chips compactos…</div>
  <span class="pop-fitness" title="Afinidade total">12</span>
  <span class="selo selo--pai">Pai</span>   <!-- selo opcional -->
</div>
```
Se `aoSelecionar`, a linha é um `<button type="button" class="pop-linha ...">` (ou
tem `role="button"`/`tabindex` acessível). Clicar chama `aoSelecionar(indiceOriginal)`.
`melhorIndice` recebe classe `pop-linha--melhor`. Ordem exibida: a ordem do array
recebido; numere de 1 a N.

### `VIS.desenharMesa(canvas, opcoes)`
```
opcoes = { ordem, afinidades, mostrarValores=true, titulo='', subtitulo='',
           destaqueAssentos=[], destaqueArestas=[], assentoFoco=null }
```
Desenha mesa redonda: anel, 8 assentos na ordem dada, nomes fora do anel, valor de
cada aresta (afinidade) dentro do anel, cor verde/vermelha/cinza conforme sinal,
espessura proporcional a |valor|. Centro: `titulo` (grande) e `subtitulo`.
Destaques: assento com contorno e aresta mais espessa. Fundo transparente.
Deve funcionar bem em ~560×560 CSS px e em miniaturas ~260×260.

### `VIS.desenharConvergencia(canvas, { historico, geracaoAtual, otimo })`
Gráfico de linhas: melhor (verde sólida) e média (azul tracejada); opcional faixa
do pior (cinza clara) e linha horizontal do ótimo (dourada tracejada, se `otimo`
numérico). Eixos com gerações e valores, legenda textual no topo, grade suave.
Se `historico` vazio, mensagem "Aguardando a primeira geração…".

### `VIS.renderizarTabelaAfinidades(container, { afinidades, convidados, destaquePares? })`
Tabela 8×8 com cabeçalhos de nomes (com ponto de cor), células coloridas por valor
(verde positivo, vermelho negativo, neutro cinza; diagonal apagada, valor "—").
Cada célula tem `title` "Ana × Bruno: +4". Legenda de cores abaixo. `destaquePares`
opcional = `[[a,b], ...]` adiciona contorno nas células correspondentes.

### Observações de desenho
- Paleta de arestas: positivo `#2f8f83`, negativo `#c9544a`, zero `#b9b3a6`.
- Fonte: `system-ui, 'Segoe UI', sans-serif` nos canvases (não depender de fontes
  externas).
- Sem imagens externas, sem emojis dentro do canvas.
- Nada de `requestAnimationFrame` contínuo: desenhe sob demanda.
- Escape HTML em qualquer texto dinâmico.

## 5. Contrato da página — `index.html` + `css/estilo.css`

### 5.1 Conteúdo obrigatório
Cabeçalho com: título do trabalho, tema, disciplina, autores
(André Mendonça Valane; Marcos Lopes Ribeiro) e link para o projeto de referência
`https://ravarmes.github.io/tpa/ag_caixeiroviajante_6cidades.html`.

Cartões-resumo no topo: melhor afinidade (`#heroMelhor`), geração atual
(`#heroGeracao`), ótimo global (`#heroOtimo`, "33") e tamanho da população
(`#heroPopulacao`). Incluir `#heroStatus` para uma frase de estado.

Seção de simulação (`#simulacao`), com:

- **Stepper** com 8 botões `.passo[data-etapa]` e `data-etapa` =
  `cromossomo | populacao | fitness | selecao | cruzamento | mutacao |
  substituicao | resultado`. Cada botão tem número e rótulo. A etapa atual recebe
  `.passo--ativo`; etapas já visitadas, `.passo--concluido`.
- Botões `#btnAvancar` ("Próxima etapa"), `#btnAuto` ("Executar automático"),
  `#btnReiniciar` ("Reiniciar").
- Configurações: `#cfgPopulacao` (number, 6–16, passo 2, padrão 10),
  `#cfgMutacao` (range 0–50, padrão 15) com `#cfgMutacaoValor` ("15%"),
  `#cfgGeracoes` (number, 1–100, padrão 25),
  `#cfgVelocidade` (range 1–10, padrão 5) com `#cfgVelocidadeValor`,
  `#cfgSemente` (number, padrão 67). Mudanças disparam reconfiguração via
  evento `change`.
- Palco: `<canvas id="canvasMesa">` (quadrado, ~560 px, `width/height` deixados
  para o JS), `#legendaMesa` (legenda fixa), cartão `#melhorCartao` com
  `#melhorOrdem` e `#melhorFitness`.
- Painel da etapa: `#etapaNumero`, `#etapaTitulo`, `#etapaDescricao`,
  `#detalhesEtapa` (conteúdo dinâmico), `#avisoEtapa` (`aria-live="polite"`).
- População atual: `#listaPopulacao` (+ contador `#populacaoContador`).
- Convergência: `<canvas id="canvasConvergencia">`, além de `#statGeracao`,
  `#statMelhor`, `#statMedia`, `#statOtimo`.

Seção “Entenda o algoritmo” (`#documentacao`) com um cartão por etapa do trabalho
(cromossomo, população inicial, fitness, seleção, cruzamento, mutação,
substituição/nova geração, resultado final). Cada cartão tem texto didático e um
placeholder de exemplo: `#exCromossomo`, `#exPopulacao`, `#exFitness`,
`#exSelecao`, `#exCruzamento`, `#exMutacao`, `#exSubstituicao`, `#exResultado`.
Incluir também:
- `#tabelaAfinidades` (matriz completa); legenda de leitura.
- Um cartão “Como o fitness é calculado” com a fórmula e um exemplo numérico
  estático (pode ser preenchido pelo app em `#exFitness`).
- Pseudocódigo do laço genético (estático, em `<pre>`), com seleção por torneio,
  OX, mutação por troca e elitismo.
- Seção “Como executar” (abrir `index.html` no navegador; sem instalação) e
  “Referências” (link do projeto base e bibliografia curta: Goldberg; Mitchell;
  Holland — sem inventar URLs).
- Rodapé com disciplina, autores e ano.

### 5.2 Classes para conteúdo dinâmico
O CSS **precisa** estilizar (o app e a VIZ geram esse HTML):
- `.chips`, `.chips--compactos`, `.gene`, `.gene--P1`, `.gene--P2`,
  `.gene--destaque`, `.gene__ponto`, `.gene__nome`.
- `.pop-linha` e variantes `--pai`, `--filho`, `--mutado`, `--elite`,
  `--eliminado`, `--foco`, `--remanescente`, `--melhor`; `.pop-pos`,
  `.pop-cromo`, `.pop-fitness`.
- `.selo` e variantes `--pai`, `--filho`, `--mutado`, `--elite`, `--eliminado`,
  `--otimo`.
- `.detalhe-secao`, `.detalhe-titulo`, `.tabela`, `.tabela--compacta`,
  `.duas-colunas`, `.metrica`, `.metrica__valor`, `.metrica__rotulo`,
  `.aviso`, `.aviso--destaque`, `.fitness-total`, `.lista-torneios`,
  `.torneio`, `.torneio__participantes`, `.torneio__vencedor`, `.seta`,
  `.vazio`, `.exemplo-doc`, `.mini-canvas`, `.matriz-wrap`,
  `.matriz-afinidades`, `.matriz-celula`, `.matriz-nome`, `.legenda-cores`.
- Estados/Utilitários: `.oculto` (display:none), `.so-leitor` (sr-only).

Use `<table>` semântica nos detalhes; não dependa de classes utilitárias
inexistentes. O app pode usar `class="tabela"` etc. — essas classes devem existir.

### 5.3 Design
- Visual acolhedor de “jantar”: fundo creme, cartões brancos, verde-profundo,
  dourado e terracota como acentos; tipografia serifada nos títulos
  (`Georgia, 'Times New Roman', serif`) e sans no corpo.
- Layout responsivo: desktop em duas colunas (visual + narrativa), empilhado em
  telas < 1000 px; matriz com rolagem horizontal no mobile.
- Acessibilidade: contraste AA, foco visível, `aria-label` nos botões de ícone,
  `aria-current="step"` no passo ativo, textos alternativos nos canvases
  (`role="img"` + `aria-label` atualizado pelo app).
- Animações discretas (transições ≤ 250 ms); respeitar
  `@media (prefers-reduced-motion: reduce)`.
- Impressão: esconder controles e manter o conteúdo legível (opcional, mas bom).

## 6. Aplicação — `js/app.js` (global `APP`, integração)

Máquina de estados com etapas na ordem acima. Regras:

1. Ao carregar: lê DADOS, calcula o ótimo por força bruta (`AG.otimoForcaBruta`),
   preenche heróis, tabela de afinidades e exemplos da documentação usando
   `AG.simular({...padrão, semente: 67})`. Estado inicial: etapa `cromossomo`,
   sem população; canvas mostra uma ordem-exemplo (ex.: a ordem natural 0..7) e a
   narrativa explica o cromossomo.
2. `APP` expõe `iniciar()`, `irPara(etapa)`, `avancar()`, `reiniciar()`,
   `alternarAuto()` para depuração.
3. Gerar a população inicial cria a geração 1 (10 indivíduos, fitness calculado),
   registra histórico e mostra a lista completa com fitness. A população inicial
   deve ser diversa (sem duplicatas).
4. **Fitness**: escolhe o melhor indivíduo (ou o clicado na lista; guardar
   `indiceFoco`) e mostra a soma par a par em tabela + destaque das arestas no
   canvas + total. Fórmula visível.
5. **Seleção**: executa `AG.selecionar(pop, 4, 3, rng)` uma única vez por geração
   (guardar em estado; não re-sortear ao voltar etapa). Mostra os torneios
   (participantes e vencedor) e os 4 pais com selo. Explica que torneio foi
   escolhido porque o fitness pode ser negativo (roleta exigiria ajuste).
6. **Cruzamento**: pareia pais (0×1, 2×3) com `AG.cruzamentoOX`; mostra cortes,
   chips com origem P1/P2, o segmento copiado e a ordem de preenchimento. Canvas
   mostra o primeiro filho.
7. **Mutação**: aplica `AG.mutacaoTroca` em cada filho com probabilidade
   configurada; se nenhum for sorteado, força um. Mostra antes/depois e taxa
   efetiva. Canvas mostra o primeiro filho mutado (com assentos trocados
   destacados).
8. **Substituição**: chama `AG.novaPopulacao` com elitismo, atualiza população,
   incrementa geração, grava histórico. Mostra elite, filhos, remanescentes,
   eliminados (com fitness), resumo da nova geração. Se `geracao === geracoes`,
   `#btnAvancar` leva ao resultado.
9. **Resultado final**: melhor global no canvas (com valores), fitness, geração em
   que apareceu, comparação com o ótimo 33 (percentual), resumo do histórico
   (melhor/média final), e comentário textual gerado a partir dos números
   (ex.: “atingiu o ótimo na geração 4; a média subiu de X para Y”). Mostra também
   se o resultado é ótimo global e a ordem no sentido inverso é equivalente.
10. Auto: se não houver população, inicializa; executa uma geração por tick
    (seleção→cruzamento→mutação→substituição) com atraso derivado da velocidade
    (mapa: 1→1600 ms … 10→120 ms; padrão 5→600 ms); atualiza canvas, lista,
    gráfico e heróis; para em `geracoes` e vai ao resultado. Botão alterna
    “Executar automático”/“Pausar”. `#btnReiniciar` restaura o estado inicial
    (mantendo as configurações atuais) e limpa o auto.
11. Mudar qualquer configuração reinicia a simulação com os novos valores
    (avisar em `#avisoEtapa`) e re-renderiza.
12. Navegação: clicar num passo futuro calcula o que faltar (sem animação);
    clicar num passo anterior apenas reexibe os dados guardados da geração atual.
    Ao avançar de `substituicao` para `selecao`, os artefatos da geração anterior
    são descartados (novo sorteio).
13. Redesenhar mesa/gráfico no resize (debounce ~150 ms) usando o estado atual.
14. `#avisoEtapa` anuncia mudanças relevantes; nunca usar `alert`.
15. Sem erros no console; tratar cliques fora de ordem (ex.: Cruzamento sem
    população) navegando automaticamente para a etapa necessária.

## 7. Testes — `testes/teste_ag.js`

Node puro (`node testes/teste_ag.js`), sem dependências. Carregar `js/dados.js` e
`js/ag.js` com `vm`/`require` adaptado (eles declaram `const` globais; use
`fs.readFileSync` + `vm.runInThisContext` e depois acesse os globais). Casos:

1. `AG.fitness` da ordem ótima = 33; aresta última→primeira contada; uma
   permutação com valores conhecidos confere com soma manual.
2. `AG.avaliar` retorna n pares e o total igual a `AG.fitness`.
3. `AG.otimoForcaBruta` retorna 33, 5040 avaliações e ordens válidas.
4. `AG.gerarPopulacao`: tamanho correto, permutações válidas, sem duplicatas.
5. `AG.torneio`: participantes distintos, tamanho correto, vencedor é o de maior
   fitness entre os participantes.
6. `AG.selecionar`: 4 selecionados distintos; torneios registrados.
7. `AG.cruzamentoOX`: filhos são permutações válidas; segmento `[i..j]` do filho 1
   é igual ao do pai 1; mapa tem n posições com 'P1'/'P2' coerentes; cortes
   válidos em 200 sorteios.
8. `AG.mutacaoTroca`: multiconjunto preservado; exatamente duas posições mudam
   (quando os genes sorteados são diferentes) e `posA !== posB`.
9. `AG.novaPopulacao`: tamanho exato, ordenada desc, elite preservada, sem
   duplicatas de cromossomo, eliminados corretos.
10. `AG.simular`: determinístico (duas execuções com mesma semente ⇒ mesmo
    resultado), histórico com `geracoes` itens, fitness não decrescente no melhor,
    e semente 67 atinge 33.
11. Validação da matriz: simétrica, diagonal zero, valores entre -5 e 5.

Imprimir resumo `OK …` por teste e sair com código 1 em falha (use `assert`).
**O motor só é considerado pronto quando todos os testes passarem.**

## 8. Qualidade e restrições finais

- Tudo em PT-BR, inclusive comentários relevantes; sem texto placeholder “Lorem”.
- Sem bibliotecas/CDNs/fontes externas; funciona offline via duplo clique.
- Sem `innerHTML` com dados fornecidos pelo usuário (aqui não há entrada de texto).
- Code style: 2 espaços, `const`/`let`, ponto e vírgula, funções pequenas.
- Comentários didáticos no motor (uma linha antes de cada bloco importante).
- A página deve abrir já com os exemplos da documentação preenchidos, mesmo antes
  de o usuário iniciar a simulação.
- Título da página: “AG · Mesa Redonda — TPA”.
- Meta tags: charset, viewport, description.

## 9. Referência visual

O projeto base (`https://ravarmes.github.io/tpa/ag_caixeiroviajante_6cidades.html`)
usa botões por etapa, canvas da rota, lista da população com fitness e melhor
solução. Mantenha essa lógica didática de “avançar etapa”, mas com acabamento
visual superior, layout responsivo e narrativa mais clara. Não copie o CSS.

