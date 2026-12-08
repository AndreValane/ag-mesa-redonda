# Organização de convidados em uma mesa redonda com algoritmo genético

**Disciplina:** TPA — Técnicas de Programação Avançadas  
**Autores:** André Mendonça Valane; Marcos Lopes Ribeiro  
**Data:** dezembro de 2026  
**Site publicado:** <https://andrevalane.github.io/ag-mesa-redonda/>  
**Artefato principal:** `index.html` — página interativa e offline que apresenta o problema, o algoritmo e a simulação passo a passo. A versão de arquivo único `TPA_AG_Mesa_Redonda.html` reúne HTML, CSS e JavaScript em um só documento.

## 1. Resumo e objetivo

Este trabalho aplica um algoritmo genético (AG) ao problema de organizar oito convidados em uma mesa redonda de modo a maximizar a soma das afinidades entre vizinhos. Cada arranjo é representado por uma permutação dos convidados; a função de fitness soma as oito arestas do ciclo, incluindo a que fecha a mesa. O motor implementa seleção por torneio com `k = 3`, cruzamento Order Crossover (OX) de dois cortes, mutação por troca de posições e substituição geracional com elitismo 2. Com a configuração padrão e a semente 67, a simulação encontra o ótimo global 33 na geração 6, em uma ordem equivalente à rotação inversa de Ana–Felipe–Carla–Henrique–Elisa–Bruno–Gabriela–Diego. O resultado foi confrontado com a força bruta, que avalia 5.040 arranjos circulares e confirma 33 como ótimo único a menos de rotação e inversão. A página foi validada em Chrome headless, e o motor possui 24 testes automatizados, todos aprovados.

O objetivo específico é duplo: construir uma implementação correta e reproduzível do AG e, ao mesmo tempo, tornar visíveis os conceitos de modelagem por permutação, fitness, seleção, cruzamento, mutação, substituição e comparação com a solução exata. O trabalho não pretende propor um novo algoritmo; pretende usar um problema pequeno e verificável para explicar, com números reais, como um AG funciona e quais são seus limites.

## 2. Problema e modelagem

O problema consiste em distribuir oito convidados — Ana, Bruno, Carla, Diego, Elisa, Felipe, Gabriela e Henrique — em oito assentos numerados ao redor de uma mesa circular. Cada convidado ocupa exatamente um assento. A qualidade de uma mesa é medida pela soma das afinidades entre convidados que sentam lado a lado. Como a mesa não tem cabeceira, o convidado do último assento também é vizinho do primeiro: o arranjo é um ciclo, não uma fila.

O cromossomo é uma **permutação dos ids dos convidados na ordem dos assentos**. Por exemplo,

```text
[3, 1, 5, 2, 4, 0, 7, 6]
```

significa, na ordem dos assentos: Diego, Bruno, Felipe, Carla, Elisa, Ana, Henrique e Gabriela. Nesse caso, Gabriela é vizinha de Diego porque a aresta final fecha o círculo. Cada posição do vetor é um assento; cada valor é um convidado. A restrição de “um convidado por assento” é garantida pela própria definição de permutação: todos os oito ids aparecem exatamente uma vez. Os operadores foram escolhidos para preservar essa propriedade, de modo que nenhum filho ou mutante possa repetir ou perder um convidado.

A circularidade reduz o espaço de busca. Se as mesas fossem filas, haveria `8! = 40.320` arranjos lineares. Como uma rotação inteira da mesa descreve o mesmo arranjo, basta fixar um convidado em uma posição para eliminar as rotações: restam `7! = 5.040` arranjos circulares. Além disso, como a matriz de afinidades é simétrica, percorrer a mesa no sentido inverso produz o mesmo fitness; assim, a menos de rotação e inversão, há `7! / 2 = 2.520` classes de mesas distintas. A força bruta do projeto fixa o convidado 0 na primeira posição e avalia as 5.040 permutações restantes, sem eliminar a inversão. Por isso ela encontra duas ordens ótimas — uma e sua inversa — que representam a mesma mesa.

| Espaço considerado | Cálculo | Tamanho |
|---|---:|---:|
| Permutações lineares dos oito convidados | `8!` | 40.320 |
| Arranjos circulares, com rotação eliminada | `7!` | 5.040 |
| Classes a menos de rotação e inversão | `7! / 2` | 2.520 |

## 3. Dados e matriz de afinidades

Os convidados são identificados por um índice inteiro, usado no cromossomo e na matriz:

| id | 0 | 1 | 2 | 3 | 4 | 5 | 6 | 7 |
|---|---|---|---|---|---|---|---|---|
| Convidado | Ana | Bruno | Carla | Diego | Elisa | Felipe | Gabriela | Henrique |

A matriz `A` é simétrica, tem diagonal zero e valores inteiros de −5 a +5. A célula `A[a][b]` representa a afinidade de `a` com `b` quando sentam lado a lado. A diagonal é zero porque ninguém senta ao lado de si mesmo; a simetria reflete a hipótese de que a afinidade entre dois convidados não depende da ordem em que são lidos.

| Convidado | Ana | Bruno | Carla | Diego | Elisa | Felipe | Gabriela | Henrique |
|---|---:|---:|---:|---:|---:|---:|---:|---:|
| **Ana** | 0 | -3 | 0 | +4 | -5 | +5 | 0 | -3 |
| **Bruno** | -3 | 0 | -3 | 0 | +4 | -5 | +5 | 0 |
| **Carla** | 0 | -3 | 0 | -2 | 0 | +4 | -5 | +3 |
| **Diego** | +4 | 0 | -2 | 0 | -3 | +1 | +3 | -5 |
| **Elisa** | -5 | +4 | 0 | -3 | 0 | -2 | +1 | +5 |
| **Felipe** | +5 | -5 | +4 | +1 | -2 | 0 | -3 | +1 |
| **Gabriela** | 0 | +5 | -5 | +3 | +1 | -3 | 0 | -3 |
| **Henrique** | -3 | 0 | +3 | -5 | +5 | +1 | -3 | 0 |

A leitura é direta: a linha de Ana mostra que ela tem +5 com Felipe, +4 com Diego, 0 com Carla e Gabriela, −3 com Bruno e Henrique e −5 com Elisa. Para descobrir os melhores vizinhos de um convidado, percorre-se a linha correspondente e procuram-se os maiores valores. Valores negativos representam vizinhanças desagradáveis que o fitness desconta; não são erros nem ausência de dado.

A força bruta sobre essa matriz retorna **33** como maior fitness possível. O arranjo ótimo é Ana–Felipe–Carla–Henrique–Elisa–Bruno–Gabriela–Diego, e sua inversão também vale 33. A soma das oito arestas desse arranjo é detalhada na seção 4 e totaliza 33.

## 4. Função de fitness

Para um cromossomo `c` de `n` convidados, o fitness é a soma circular das afinidades entre cada assento e o próximo:

```text
f(c) = Σ(i = 0 .. n−1) A[ c[i] ][ c[(i + 1) mod n] ]
```

Com `n = 8`, há oito arestas. O termo `(i + 1) mod n` faz o último assento apontar de volta para o primeiro, incluindo a aresta de fechamento. O fitness é uma medida de recompensa: **quanto maior, melhor**. Não há normalização; o valor pode ser negativo, e isso é intencional.

O máximo teórico bruto seria `8 × 5 = 40`, mas a matriz não permite que todas as arestas valham +5 simultaneamente. A força bruta mostra que o maior valor atingível é 33. O exemplo da ordem ótima é, portanto, também o exemplo numérico do cálculo:

```text
f = +5 + 4 + 3 + 5 + 4 + 5 + 3 + 4 = 33
```

Valores negativos aparecem de fato nas populações iniciais. Com a semente 67, a geração 1 tem melhor fitness 7 e média −4,5; um dos indivíduos chega a −21. Na geração 2, o pior indivíduo ainda tem −14. Isso mostra por que a seleção precisa funcionar bem com números negativos: a roleta proporcional clássica exigiria deslocar ou normalizar todos os valores antes de convertê-los em probabilidades.

## 5. Operadores

O laço evolutivo segue a ordem seleção → cruzamento → mutação → substituição. A cada geração são selecionados quatro pais, formando dois casais; cada casal gera dois filhos pelo OX. Os quatro filhos passam pela mutação com probabilidade configurada e disputam espaço com a elite e os remanescentes na nova população.

### 5.1 Seleção por torneio com `k = 3`

Cada torneio sorteia **três indivíduos distintos** da população, sem reposição, e vence o de maior fitness. Empates no topo são resolvidos por sorteio com o RNG. O processo se repete até haver quatro pais com índices distintos, sempre que possível. Quando o vencedor de um novo torneio já foi escolhido, o torneio é repetido; se o espaço se esgotar, o algoritmo completa os pais com os melhores indivíduos ainda não selecionados.

Um exemplo real da primeira geração com semente 67:

| Torneio | Participantes (fitness) | Vencedor |
|---|---|---:|
| 1 | #8 (−6), #3 (−21), #4 (0) | #4 (0) |
| 2 | #10 (7), #2 (−10), #1 (−6) | #10 (7) |
| 3 | #2 (−10), #6 (−4), #5 (−8) | #6 (−4) |
| 4 | #1 (−6), #10 (7), #8 (−6) | #10 (7) |
| 5 | #1 (−6), #5 (−8), #7 (−1) | #7 (−1) |

Os números com `#` são posições na população, não ids de convidados. O quarto torneio repetiu o vencedor #10; por isso foi necessário um quinto torneio para obter o quarto pai distinto. Os pais resultantes foram #4, #10, #6 e #7.

O torneio é preferível à roleta porque o fitness pode ser negativo — a roleta exigiria deslocar ou normalizar os valores — e porque compara apenas os participantes da rodada, sem depender da escala absoluta. Com `k = 3`, a pressão seletiva é moderada; aumentar `k` aumentaria a pressão e reduziria a diversidade.

### 5.2 Cruzamento OX de dois cortes

O Order Crossover preserva a ordem relativa dos genes e devolve permutações válidas. Sorteiam-se dois cortes `i < j`, com segmento menor que a permutação inteira. O primeiro filho copia o trecho `[i..j]` do pai 1; as posições restantes são preenchidas, a partir de `(j + 1) mod n` e dando a volta, com os genes do pai 2 que ainda não foram usados, na ordem em que aparecem. O segundo filho é simétrico: copia o segmento do pai 2 e completa com a ordem do pai 1.

Exemplo real com a semente 67:

- Pai 1: `[5, 4, 2, 6, 1, 7, 0, 3]` = Felipe, Elisa, Carla, Gabriela, Bruno, Henrique, Ana, Diego; fitness 0.
- Pai 2: `[3, 2, 1, 4, 6, 7, 5, 0]` = Diego, Carla, Bruno, Elisa, Gabriela, Henrique, Felipe, Ana; fitness 7.
- Cortes nos índices 2 e 3, ou seja, no trecho dos 3º e 4º assentos: Carla e Gabriela vêm do pai 1.
- Preenchimento do filho 1 com os genes do pai 2 a partir do índice 4, pulando os já usados: Henrique, Felipe, Ana, Diego, Bruno, Elisa.
- Filho 1: `[1, 4, 2, 6, 7, 5, 0, 3]` = Bruno, Elisa, Carla, Gabriela, Henrique, Felipe, Ana, Diego; fitness 6.
- Filho 2: `[2, 6, 1, 4, 7, 0, 3, 5]` = Carla, Gabriela, Bruno, Elisa, Henrique, Ana, Diego, Felipe; fitness 15.

O filho 2 supera ambos os pais no exemplo. A página usa chips P1/P2 para indicar a origem de cada gene, além dos cortes e da ordem de preenchimento. Como o segmento é copiado e o preenchimento só usa genes ausentes, o resultado é sempre uma permutação completa.

### 5.3 Mutação por troca

A mutação escolhe duas posições distintas e troca os convidados que estão nelas. A operação preserva o multiconjunto de genes: nenhum convidado desaparece, nenhum se repete. Ela não calcula fitness por si só; quem chama recalcula o valor depois da troca.

Exemplo gerado com os mesmos operadores e a semente 67:

```text
Antes:  [1, 4, 2, 6, 7, 5, 0, 3]   fitness 6
Troca:  posições 1 e 8  (Bruno ↔ Diego)
Depois: [3, 4, 2, 6, 7, 5, 0, 1]   fitness −8
```

A troca não garante melhora; neste exemplo ela piorou o fitness. Esse é o papel da mutação: introduzir diversidade e permitir que a busca explore arranjos que o cruzamento sozinho não produziria. A taxa é de **15% por filho**. Com quatro filhos por geração, a probabilidade de pelo menos um ser sorteado é `1 − 0,85^4 ≈ 47,8%`; para evitar uma geração totalmente presa às combinações dos pais, a aplicação força uma mutação em um filho sorteado quando nenhum foi escolhido e a taxa é maior que zero. Isso mantém a garantia didática de diversidade, embora altere ligeiramente a taxa efetiva para cima.

### 5.4 Substituição geracional com elitismo 2

A nova população é montada nesta ordem: primeiro os **dois melhores** da geração anterior, copiados sem alteração (elite); depois os filhos, na ordem em que foram gerados; depois os melhores indivíduos antigos ainda não usados (remanescentes); por fim, se ainda faltar espaço, imigrantes aleatórios únicos. Cromossomos duplicados são removidos, mantendo a primeira ocorrência. A população final tem exatamente o tamanho configurado e é ordenada por fitness decrescente.

Na transição da geração 1 para a 2, com semente 67, a composição real foi:

| Origem | Quantidade | Fitness dos indivíduos |
|---|---:|---|
| Elite | 2 | 7, 4 |
| Filhos | 4 | 15, 6, −4, −14 |
| Remanescentes | 4 | 0, −1, −6, −6 |
| Imigrantes | 0 | — |

A nova geração ficou com melhor 15, média 0,1 e pior −14; três antigos não sobreviveram. O elitismo impede queda do melhor fitness, mas não evita oscilação da média nem perda de diversidade. O filho 15 mostra que um descendente pode superar a elite.

## 6. Parâmetros padrão e semente

| Parâmetro | Valor padrão | Observação |
|---|---:|---|
| Tamanho da população | 10 | 6 a 16 na interface, de 2 em 2 |
| Gerações | 25 | 1 a 100 na interface |
| Torneio | `k = 3` | três participantes distintos por torneio |
| Pais por geração | 4 | dois casais, até quatro filhos |
| Cortes do OX | 2 | `i < j`, segmento menor que a permutação inteira |
| Taxa de mutação | 15% | por filho; 0% a 50% na interface |
| Elitismo | 2 | dois melhores preservados |
| Semente | 67 | inteiro; controla todo o RNG |
| Velocidade do modo automático | 5 | 1 a 10; afeta apenas a apresentação |

A semente importa porque o motor usa um gerador determinístico do tipo mulberry32. Toda a aleatoriedade — população inicial, participantes dos torneios, cortes do OX, posições da mutação e imigrantes — vem desse gerador. Com a mesma semente e a mesma configuração, o caminho e o resultado são idênticos; com sementes diferentes, a trajetória muda. Isso torna o experimento reproduzível e permite comparar configurações de forma justa. A semente 67 foi adotada como padrão por produzir uma demonstração curta e didática, com ótimo na geração 6; essa escolha não deve ser confundida com uma garantia de que o algoritmo sempre encontrará 33. A seção de resultados mostra justamente a variabilidade entre sementes.

## 7. Implementação e uso

| Arquivo | Responsabilidade |
|---|---|
| `index.html` | estrutura e conteúdo da página; oito etapas, textos didáticos, controles e referências |
| `css/estilo.css` | identidade visual, layout responsivo, estados dos componentes e impressão |
| `js/dados.js` | convidados, cores, matriz de afinidades e ótimo conhecido |
| `js/ag.js` | motor genético puro, sem DOM e sem dependências; RNG, fitness, seleção, OX, mutação, substituição e simulação |
| `js/visualizacao.js` | desenho da mesa, chips, lista da população, gráfico de convergência e matriz de afinidades |
| `js/app.js` | controlador da página: máquina de estados das oito etapas, modo automático, configurações e integração |
| `testes/teste_ag.js` | 24 testes do motor em Node puro |
| `ferramentas/empacotar.js` | gera a versão de arquivo único `TPA_AG_Mesa_Redonda.html` |
| `ferramentas/qa.js` | teste de integração da página em Chrome/Edge headless |
| `README.md` | este relatório |

A arquitetura separa dados, motor, visualização e controle. O motor não conhece o DOM, não usa `Math.random` e recebe o RNG como argumento, o que permite testá-lo em Node e reutilizá-lo em qualquer contexto. A visualização recebe os dados e desenha, sem estado global mutável. O controlador concentra o estado da simulação e liga o motor à interface. A página usa **scripts clássicos**, carregados no fim do `<body>` na ordem `dados.js`, `ag.js`, `visualizacao.js` e `app.js`, expondo os globais `DADOS`, `AG`, `VIS` e `APP`. Não há módulos ES, `fetch`, CDN, fontes externas nem instalação: o projeto funciona por `file://`, com duplo clique em `index.html`.

Os controles principais são: os oito botões de etapa; **Próxima etapa**, que avança a narrativa; **Executar automático/Pausar**, que roda uma geração por ciclo; **Reiniciar**, que volta ao início mantendo a configuração; e os campos **População** (6–16), **Mutação** (0–50%), **Gerações** (1–100), **Velocidade** (1–10) e **Semente**, cuja alteração reinicia a simulação. Nas etapas População e Fitness, clicar em um indivíduo abre o cálculo par a par do fitness. A mesa mostra assentos, arestas e valores; o gráfico mostra melhor, média e a linha do ótimo 33. A página é responsiva: em telas largas, mesa e narrativa ficam lado a lado; abaixo de 1000 px, o conteúdo se empilha e a matriz ganha rolagem horizontal. O QA headless verificou 1440 px e 390 px sem rolagem horizontal indevida.

Para gerar a versão de arquivo único, útil para entregar ou compartilhar:

```bash
node ferramentas/empacotar.js
```

O comando lê `index.html`, embute `css/estilo.css` e os quatro scripts e grava `TPA_AG_Mesa_Redonda.html` na raiz. O arquivo resultante contém CSS e JavaScript embutidos, continua funcionando offline e não depende da pasta original. Se o código-fonte for alterado, a versão única deve ser regenerada.

A página também está publicada no GitHub Pages em <https://andrevalane.github.io/ag-mesa-redonda/>, servida diretamente da branch `main` do repositório <https://github.com/AndreValane/ag-mesa-redonda>.

## 8. Resultados

Com a configuração padrão e a semente 67, a convergência do melhor fitness foi:

| Geração | Melhor | Média da população |
|---:|---:|---:|
| 1 | 7 | −4,5 |
| 2 | 15 | 0,1 |
| 3 | 15 | 6,0 |
| 4 | 24 | 10,0 |
| 5 | 26 | 14,1 |
| 6 | **33** | 18,3 |
| 7 | 33 | 17,7 |
| 25 | 33 | 18,9 |

O melhor fitness subiu de 7 para 15, estagnou na geração 3 e então avançou para 24, 26 e 33. A partir da geração 6, permaneceu em 33 até a geração 25. A média, por sua vez, oscilou entre 17,7 e 21,2 depois da geração 6, terminando em 18,9; isso mostra que o elitismo protege o melhor indivíduo, mas a população como um todo continua mudando.

A ordem final encontrada foi:

```text
Bruno → Elisa → Henrique → Carla → Felipe → Ana → Diego → Gabriela
[1, 4, 7, 2, 5, 0, 3, 6]
```

Essa ordem é uma rotação da inversa de Ana–Felipe–Carla–Henrique–Elisa–Bruno–Gabriela–Diego, a ordem ótima conhecida. Como a mesa é circular e a matriz é simétrica, as duas descrevem a mesma solução. O resultado atinge **33/33 = 100%** do ótimo, com diferença zero.

A força bruta avalia **5.040** arranjos circulares e retorna fitness 33, com duas ordens ótimas (a ordem e sua inversa). Isso confirma que 33 não é apenas o melhor resultado do AG: é o ótimo global do problema. Também confirma que o AG, nessa execução, não ficou preso em um ótimo local.

O desempenho não é igual para todas as sementes. Em um experimento com as sementes 1 a 20, **14 atingiram 33** em até 25 gerações. Entre essas 14, a geração de encontro variou de 7 a 25, com média 17,0. As seis que não atingiram o ótimo terminaram entre 20 e 27: sementes 2 (26), 4 (21), 7 (26), 14 (26), 15 (20) e 19 (27). A variabilidade é esperada: a população é pequena (10 indivíduos), o número de gerações é limitado e cada semente produz uma trajetória diferente de amostragem, cruzamento e mutação.

| Indicador (sementes 1–20) | Valor |
|---|---:|
| Sementes que atingiram 33 | 14 de 20 (70%) |
| Menor geração de encontro | 7 |
| Geração média de encontro | 17,0 |
| Maior geração de encontro | 25 |
| Melhor fitness das que não atingiram | 20 a 27 |

A conclusão é a esperada para um algoritmo genético: ele é uma busca estocástica eficiente, mas **não garante** o ótimo em uma execução. O elitismo garante que o melhor fitness não piore, não que ele chegue ao máximo global. Aumentar o número de gerações, rodar várias sementes e comparar resultados é uma forma simples e honesta de lidar com essa limitação.

## 9. Atendimento aos oito itens do trabalho

| Item | Onde está na página | Onde está neste relatório |
|---|---|---|
| 1. Cromossomo e representação por permutação | etapa 1 em `#simulacao`; cartão 01 em `#documentacao` | seções 2 e 7 |
| 2. População inicial diversa | etapa 2; cartão 02; lista `#listaPopulacao` | seções 5 e 7 |
| 3. Função de fitness e cálculo par a par | etapa 3; cartão 03; tabela `#tabelaAfinidades` | seções 3 e 4 |
| 4. Seleção por torneio | etapa 4; cartão 04; torneios exibidos | seção 5.1 |
| 5. Cruzamento OX de dois cortes | etapa 5; cartão 05; chips P1/P2 | seção 5.2 |
| 6. Mutação por troca | etapa 6; cartão 06; antes/depois | seção 5.3 |
| 7. Substituição e nova geração com elitismo | etapa 7; cartão 07; elite, filhos, remanescentes e eliminados | seção 5.4 |
| 8. Resultado final e comparação com o ótimo | etapa 8; cartão 08; mesa final e gráfico | seção 8 |

## 10. Testes e validação

O motor é verificado por **24 testes** em Node puro, sem dependências. Os grupos são:

| Grupo | Cobertura | Casos |
|---|---|---:|
| 1. Utilidades | RNG determinístico, embaralhamento sem mutação da entrada, fitness da ordem ótima | 3 |
| 2. Fitness e avaliação | `avaliar` com oito pares, total coerente, criação de indivíduo sem compartilhar o vetor | 2 |
| 3. Força bruta | fitness 33, 5.040 avaliações, ordens válidas | 1 |
| 4. População inicial | tamanho, permutações válidas, ausência de duplicatas, fallback | 2 |
| 5. Torneio | participantes distintos, vencedor correto, população vazia e `k` maior que a população | 2 |
| 6. Seleção | quatro pais distintos, torneios registrados, quantidade maior que a população | 2 |
| 7. Cruzamento OX | 200 sorteios com cortes válidos, filhos permutações, mapas P1/P2, preenchimento e casos degenerados | 3 |
| 8. Mutação | multiconjunto preservado, duas posições trocadas, posições explícitas e inválidas | 2 |
| 9. Nova população | tamanho, ordenação, elite, deduplicação, eliminados, elitismo cheio e população vazia | 2 |
| 10. Simulação | determinismo, histórico completo, melhor não decrescente, semente 2026 atinge 33 | 3 |
| 11. Matriz | simétrica, diagonal zero, valores entre −5 e +5 | 1 |
| 12. Qualidade | o motor não usa `Math.random` | 1 |

O comando de reprodução é:

```bash
node testes/teste_ag.js
```

A saída observada foi `24 testes, todos passaram.` A suíte usa `assert`, imprime `OK` por caso e retorna código 1 em caso de falha. Vale notar que os testes usam a semente 2026 na configuração padrão do motor, enquanto a página usa 67 como semente inicial; ambas as execuções atingem 33.

A integração da página foi validada com Chrome headless por `node ferramentas/qa.js`. O QA percorreu as oito etapas, conferiu a população inicial, o clique em um indivíduo, o cálculo de fitness, os torneios, o OX, a mutação, a nova geração e o resultado; testou o modo automático com limite de gerações, a mudança de configuração (com reinício), o layout em 1440 px e 390 px e a ausência de erros de console. Todos os 14 blocos passaram, e o QA confirmou melhor fitness 33 na geração 6, 25 gerações executadas, histórico com 25 registros e população final coerente.

## 11. Limitações e melhorias possíveis

A primeira limitação é o tamanho do problema. Com oito convidados, a força bruta é viável e resolve o problema de forma exata em 5.040 avaliações; o AG, portanto, tem valor principalmente didático e ilustrativo, não de escala. A segunda é a ausência de garantia de ótimo: 14 de 20 sementes atingiram 33, mas seis ficaram entre 20 e 27 em 25 gerações. A terceira é a sensibilidade a parâmetros: população 10, elitismo 2, torneio 3 e mutação 15% foram escolhidos para a demonstração, não por uma sintonia fina. Populações pequenas podem perder diversidade cedo; mutação baixa pode estagnar; mutação alta pode desfazer boas combinações.

Entre as melhorias possíveis estão:

- **Operadores alternativos:** PMX (Partially Mapped Crossover) e cruzamento por ordem com reparo, além de mutação por inversão de segmento, para comparar preservação de ordem e diversidade.
- **Seleção:** ranking ou roleta com deslocamento/normalização, mantendo o torneio como referência; testar `k = 2`, `4` e `5` para medir pressão seletiva.
- **Substituição:** steady-state com substituição de parte da população, em vez de substituição geracional completa, para preservar diversidade.
- **Busca híbrida:** aplicar uma busca local (troca de pares, 2-opt) sobre os melhores indivíduos, formando um algoritmo memético.
- **Múltiplas execuções:** rodar várias sementes e reportar distribuição, média e taxa de sucesso, em vez de destacar apenas a melhor execução.
- **Paralelismo:** avaliar populações ou execuções independentes em paralelo; o motor é puro e sem estado, o que facilita essa extensão.
- **Ajuste experimental:** variar população, gerações, elitismo e mutação em uma grade controlada, registrando tempo, melhor fitness e diversidade.
- **Escala:** para mais convidados, usar heurísticas de inicialização e cache do fitness por aresta, já que cada troca afeta apenas quatro arestas.

## 12. Referências

1. PROJETO DE REFERÊNCIA. *AG do caixeiro-viajante em 6 cidades*. Disponível em: <https://ravarmes.github.io/tpa/ag_caixeiroviajante_6cidades.html>. Acesso em: dezembro de 2026.
2. GOLDBERG, David E. *Genetic Algorithms in Search, Optimization, and Machine Learning*. Reading: Addison-Wesley, 1989.
3. MITCHELL, Melanie. *An Introduction to Genetic Algorithms*. Cambridge: MIT Press, 1996.
4. HOLLAND, John H. *Adaptation in Natural and Artificial Systems*. Ann Arbor: University of Michigan Press, 1975.

## Encerramento

O trabalho apresenta uma implementação completa, testada e reproduzível de um algoritmo genético para organização de convidados em uma mesa redonda, com modelagem por permutação, fitness circular, seleção por torneio, OX, mutação por troca e elitismo. A página permite acompanhar cada etapa e comparar o resultado com a solução exata; os testes e o QA registram a validação do motor e da interface.

**André Mendonça Valane**  
**Marcos Lopes Ribeiro**  
TPA — Técnicas de Programação Avançadas, dezembro de 2026.
