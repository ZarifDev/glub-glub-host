# Glub Glub Host: regras do projeto

Estas regras valem para todo o projeto: código, arquivos, UI, testes e documentação. Se uma situação não estiver coberta aqui, aplique o espírito das regras, não a letra. Na dúvida, siga o padrão que já existe no projeto. Se não existir padrão, crie um e aplique em tudo.

## Padrão único

- Um jeito de fazer cada coisa. Antes de criar algo, procure como o projeto já resolve o mesmo problema e repita.
- Não fugir do padrão por conveniência, gosto ou "melhoria" pontual. Mudar um padrão é decisão explícita, aplicada em todo o projeto de uma vez.

## Nomes

- **O nome diz o propósito, nunca o valor.** Vale para tudo: variáveis, constantes, parâmetros, funções, tipos, enums, arquivos, pastas, classes CSS, tokens, chaves de JSON.
  - Errado: `SIXTEEN`, `TIMEOUT_5000`, `space-8`, `gray-200`, `blue`, `margin16`.
  - Certo: `DEFAULT_TIMEOUT`, `space-sm`, `surface`, `accent`, `padding-card`.
- Se o valor mudar e o nome ficar mentindo, o nome estava errado.
- Número ou texto solto no código (valor mágico) vira constante com nome pelo significado.
- Nome específico e completo. Sem abreviação obscura, sem `data`, `info`, `temp`, `helper`, `utils`, `manager`, `handler` como nome genérico.
- Booleanos e funções dizem o que fazem: `isPaused`, `findElement`, não `flag`, `process`.

## Código

- Nível sênior: limpo, modular, legível, sem excesso.
- SOLID. Uma responsabilidade por módulo. Depender de contratos (interfaces), não de implementações. `main` e `renderer` só se falam pelo contrato em `src/shared`.
- Cada coisa no seu lugar: o arquivo e a pasta dizem o que há dentro. Um arquivo, uma responsabilidade.
- Funções curtas, com um propósito. Poucos parâmetros. Retorno cedo em vez de aninhamento profundo.
- Sem duplicação, sem código morto, sem código comentado, sem abstração para um uso só.
- Não otimizar sem medir. Medir antes de trocar de algoritmo ou de linguagem.
- O app resolve sozinho todo erro que puder (outro nome, outro caminho, nova tentativa). Só pede algo ao usuário quando não há como fazer por ele.
- Tratar erros de verdade. Nada de `catch` vazio ou erro engolido.
- Sem cópia nem sobra: o único backup é o do mundo, na quantidade que o usuário escolheu. É proibido guardar cópia de qualquer outra coisa "por segurança". Na dúvida, não sobrescrever. O que o app criou e não usa mais, ele apaga.
- Segurança: sem `eval`; `contextIsolation` ligado e `nodeIntegration` desligado; nenhuma senha ou segredo gravado em fluxo ou no repositório.

## Genérico

- Toda solução vale para qualquer mod, modpack, versão do Minecraft, launcher e PC. Proibido tratar um caso pelo nome.
- O app decide pelo que dá para observar (conteúdo, origem, data, o que o launcher anotou), nunca por uma lista de nomes conhecidos.
- Uma lista de nomes só pode acelerar ou melhorar o que já funciona sem ela.
- Se algo só puder existir para alguns casos, o app diz isso na tela e oferece o caminho que funciona.

## Comentários

- Poucos e curtos. Só quando o código não consegue explicar sozinho **o porquê** (restrição, armadilha, decisão não óbvia).
- Proibido: comentar o óbvio, repetir o nome da função, narrar o que a linha faz, marcar seções com cabeçalhos decorativos, documentar tudo por hábito.
- Se um comentário precisa explicar o que o código faz, renomeie ou refatore o código.

## Sem "cara de IA"

- Nada de texto genérico, floreado ou explicativo demais em código, commits, README e UI.
- Sem ponto no meio, travessão nem reticências, em texto algum do projeto. Usar vírgula, parênteses ou ponto.
- Nada de emoji, adjetivos de marketing ou listas de funcionalidades infladas.
- Documentação enxuta: só o que ajuda a usar ou manter.

## Design

Linguagem visual da Apple (HIG): títulos grandes, listas agrupadas, cantos arredondados e materiais translúcidos. Use Montserrat em todo texto da interface, incluindo campos e códigos. A separação vem de cor de fundo, espaço e hierarquia, não de linhas.

- **Sem card à toa:** carregando, vazio e erro ficam direto na página, sem fundo, sombra nem caixa em volta. Card dentro de card é proibido.
- **Nada se move:** o que surge depois (erro, aviso, lista, progresso) ocupa um espaço que já existia e nunca empurra outro elemento.
- **Lugar fixo:** em telas do mesmo tipo, título e botões ficam sempre no mesmo lugar e com o mesmo tamanho.
- **Confirmação é pop-up:** nada que o usuário abre para confirmar empurra o conteúdo da tela. O aviso é uma frase curta e clara, que diz só o que se perde.
- **Texto de pop-up e menu à esquerda:** nunca centralizado. Só o rótulo do botão fica no centro dele.
- **Margem proporcional:** o fim da página tem a mesma margem das laterais.
- **Cartão é clicável:** o que só informa fica solto na página, apagado. Listas de itens (mods, backups) também ficam sem cartão, mesmo clicáveis: o ícone à direita mostra a ação.
- **Seções:** a distância entre seções é maior que a do título para o conteúdo dele.
- **Ordem no grupo:** primeiro as escolhas de valor, depois os interruptores, por último os botões; dentro de cada tipo, o mais usado antes e o parecido junto. O que só vale no servidor dedicado fica junto, depois do que vale também na LAN, na mesma ordem. Exceção: a ação principal do grupo, como abrir a pasta do mundo, vem em primeiro.
- **Parte escondida da página:** quem abre e fecha é o próprio título da seção, pequeno, com uma setinha logo depois do texto (`SectionToggle`). Proibido usar linha, cartão ou botão largo com seta para isso.
- **Alterar não trava:** a mudança aparece na hora e é salva em segundo plano. Se falhar, volta ao valor anterior e mostra o erro. Proibido travar a tela, esperar a nuvem ou sumir com ícones enquanto salva.
- **Sem bordas** por padrão. Borda só em botão secundário ou elemento equivalente. Borda em tudo é o visual típico de IA e está proibido.
- **Ícones:** Font Awesome, estilo preenchido (solid), um único conjunto. Não misturar estilos nem bibliotecas. Única exceção: logo de marca vem do conjunto de marcas do Font Awesome.
- **Ícone sem fundo:** o ícone aparece sozinho, na cor do texto. Proibido card, círculo ou quadrado translúcido atrás dele. Cor só quando indica estado (sucesso, aviso, perigo).
- **Área clicável inteira:** todo botão e ícone clicável ocupa o espaço que lhe cabe de borda a borda (a barra, a linha, a célula), sem folga nem envelope em volta; hover e clique valem a área toda. Proibido botão pequeno boiando numa barra ou card dentro de card, que encolhem a área clicável.
- Mesmo tipo de elemento tem sempre a mesma aparência em todas as telas.
- Ação negativa (cancelar, parar, recusar, tirar, apagar, sair) é sempre vermelha. Ícone sozinho fica neutro e vira vermelho no hover, sem fundo.
- **Dicas:** toda opção e ação tem uma (`hint`): uma frase curta que diz o que acontece, sem repetir o rótulo. Se desligar apaga algo, a dica avisa.
- **Textos curtos:** títulos, rótulos, botões, dicas e mensagens são curtos, enxutos e diretos. Nunca passam para a segunda linha dentro de botão, campo, aba ou rótulo; se não cabe, o texto é que encurta.

### Padrões de componente

Antes de desenhar algo, achar aqui o caso e usar o componente dele. Caso novo entra nesta lista.

- **Ajuste ou navegação:** linha em grupo com cartão (`ActionRow`, `SelectRow`, `ToggleRow`), ícone à direita.
- **Texto que se digita:** campo de verdade (`TextField`), com o rótulo em cima e o fundo dos campos. Nunca uma linha em cartão, que parece botão.
- **Tela de um passo (entrar com código, login):** `StepScreen`: título, campo, opções em grupo e, por último, o botão. O que se escolhe vem sempre antes do botão que confirma.
- **Criar servidor:** na própria tela do servidor (`NewServerScreen`), com as mesmas abas e opções. O hero começa como o campo do nome e se abre no hero normal ao salvar. Antes de salvar, passa pela aba Mundo, que é onde se escolhe como ele nasce (`NewWorldFields`, o mesmo de Recriar mundo).
- **Pessoa para convidar:** `InviteRow`, apagada até ser convidada, com `faPlus` à direita.
- **Botão desativado:** só contorno e texto cinza, sem preenchimento, qualquer que seja a cor dele ligado. Vem pronto no `Button`. A contagem fica no lugar do ícone, não pisca nem mexe no rótulo.
- **O que não volta (excluir servidor):** a confirmação só libera depois de 5 s (`isReadingRequired` no `ConfirmAction`), e o texto diz tudo que será apagado.
- **Confirmação com escolha:** um só pop-up (`alternative` no `ConfirmDialog`): em cima a que apaga, em vermelho, depois a que mantém, em contorno, e por último Cancelar.
- **Ação que muda ou tira algo (gerar, trocar, remover, expulsar, sair):** botão (`Button`, `ConfirmAction`) solto na página, nunca linha. Vermelho se for negativa.
- **Ações principais da aba:** no topo, lado a lado, `size="prominent"`, com a divisão dos botões do servidor, à mesma distância do topo e com as duas cores da mesma família (cheia e contorno). A que apaga o que existe, como Recriar mundo, fica com o contorno vermelho.
- **Sem cartão, linha mais baixa:** a altura alta é do cartão. Solto na página, as linhas se juntam para a seção se ler como um bloco.
- **O que só informa:** `InfoRow` solta, apagada, linhas juntas, texto à esquerda; o ícone, se houver, vai dentro do texto.
- **Item de lista (mod, backup deste PC, membro):** ícone na cor e no tamanho do texto, nome e o ícone da ação à direita (`RemovableRow`).
- **Menu (escolha ou botão direito):** um só visual, o do `SelectRow`.
- **Ícones por sentido:** importar `faFileImport`, gerar de novo `faRotateRight`, voltar ao padrão `faRotateLeft`, abrir fora do app `faArrowUpRightFromSquare`, abrir pasta `faFolderOpen`, sair ou expulsar `faRightFromBracket`, apagar `faTrash`, tirar pessoa `faUserMinus`.

### Design tokens

- Todo valor visual vem de um token: espaçamento, cor, tipografia, raio, sombra, tamanho de ícone. Nenhum número ou cor solta em componente.
- Espaçamento em múltiplos de 4 (4, 8, 16, 32 e assim por diante).
- Os nomes seguem a regra de nomes acima: pelo papel, nunca pelo valor.
  - Espaçamento e tamanho: escala por função (`space-xs`, `space-sm`, `space-md`, `space-lg`, `space-xl`).
  - Cor: pelo uso (`surface`, `surface-raised`, `text-primary`, `text-muted`, `accent`, `danger`).
- Tema claro e escuro mudam só o valor dos tokens, nunca os nomes.
- Precisa de um valor que não existe? Crie um token novo com nome pelo papel, não use valor solto.

## Commits

- Título curto em português, linha em branco, e a lista do que mudou.
- Sem linha `Co-Authored-By` nem qualquer assinatura de ferramenta. O hook `.githooks/commit-msg` remove a linha se ela aparecer; num clone novo, ativar com `git config core.hooksPath .githooks`.

## Publicação

- Publicar uma versão, inclusive por tag que dispara o workflow de release, só quando o usuário pedir explicitamente essa publicação.
- O switch Modo dev, a simulação e seus controles de edição ficam restritos à execução em desenvolvimento. A build de produção deve excluí-los e aplicar os presets padrão por estado.

## Testes do agente

- Durante alterações e testes, nunca fechar nem reiniciar um servidor em uso, seja local ou remoto.
- Verificar só com `npm test`, `npm run typecheck` e `npm run build`.
- Não abrir o Electron (app ou scripts de sondagem) nem tirar prints para confirmar algo: o usuário usa o mesmo PC. Quando precisar confirmar na prática, dizer o que testar e esperar o resultado.
