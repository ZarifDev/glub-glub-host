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
- Tratar erros de verdade. Nada de `catch` vazio ou erro engolido.
- Segurança: sem `eval`; `contextIsolation` ligado e `nodeIntegration` desligado; nenhuma senha ou segredo gravado em fluxo ou no repositório.

## Comentários

- Poucos e curtos. Só quando o código não consegue explicar sozinho **o porquê** (restrição, armadilha, decisão não óbvia).
- Proibido: comentar o óbvio, repetir o nome da função, narrar o que a linha faz, marcar seções com cabeçalhos decorativos, documentar tudo por hábito.
- Se um comentário precisa explicar o que o código faz, renomeie ou refatore o código.

## Sem "cara de IA"

- Nada de texto genérico, floreado ou explicativo demais em código, commits, README e UI.
- Nada de emoji, adjetivos de marketing ou listas de funcionalidades infladas.
- Documentação enxuta: só o que ajuda a usar ou manter.

## Design

Linguagem visual da Apple (HIG): títulos grandes, listas agrupadas, cantos arredondados e materiais translúcidos. Use Montserrat em todo texto da interface, incluindo campos e códigos. A separação vem de cor de fundo, espaço e hierarquia, não de linhas.

- **Sem card à toa:** carregando, vazio e erro ficam direto na página, sem fundo, sombra nem caixa em volta. Card dentro de card é proibido.
- **Nada se move:** o que surge depois (erro, aviso, lista, progresso) ocupa um espaço que já existia e nunca empurra outro elemento.
- **Lugar fixo:** em telas do mesmo tipo, título e botões ficam sempre no mesmo lugar e com o mesmo tamanho.
- **Confirmação é pop-up:** nada que o usuário abre para confirmar empurra o conteúdo da tela.
- **Sem bordas** por padrão. Borda só em botão secundário ou elemento equivalente. Borda em tudo é o visual típico de IA e está proibido.
- **Ícones:** Font Awesome, estilo preenchido (solid), um único conjunto. Não misturar estilos nem bibliotecas. Única exceção: logo de marca vem do conjunto de marcas do Font Awesome.
- **Ícone sem fundo:** o ícone aparece sozinho, na cor do texto. Proibido card, círculo ou quadrado translúcido atrás dele. Cor só quando indica estado (sucesso, aviso, perigo).
- **Área clicável inteira:** todo botão e ícone clicável ocupa o espaço que lhe cabe de borda a borda (a barra, a linha, a célula), sem folga nem envelope em volta; hover e clique valem a área toda. Proibido botão pequeno boiando numa barra ou card dentro de card, que encolhem a área clicável.
- Mesmo tipo de elemento tem sempre a mesma aparência em todas as telas.
- Ação negativa (cancelar, parar, recusar, tirar, apagar, sair) é sempre vermelha.
- **Textos curtos:** títulos, rótulos, botões, dicas e mensagens são curtos, enxutos e diretos. Nunca passam para a segunda linha dentro de botão, campo, aba ou rótulo; se não cabe, o texto é que encurta.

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
