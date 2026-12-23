# Contexto do Glub Glub Host

Leia antes de mexer. As regras de código, design, commits e testes estão no `AGENTS.md`.

## O que é

App Windows (Electron + React + TypeScript) para amigos jogarem Minecraft Java sem host fixo. Quem clica **Ligar Servidor** ou **Abrir LAN** baixa o mundo, hospeda no próprio PC e devolve o mundo ao parar. Público-alvo leigo: tudo automático, sem configuração fora do app.

- Código e instalador: `github.com/ZarifDev/glub-glub-host` (público; só o dono altera `main` e tags `v*`).
- Versão **0.1.96**. Falta testar com outra pessoa.

## Como funciona

| Parte | Como |
|---|---|
| Servidor | 1 servidor = 1 mundo = 1 repositório GitHub **sempre privado** |
| Login | OAuth Device Flow, conta de cada um; token cifrado com `safeStorage` |
| Google Drive | Alternativa ao GitHub, oferecida só com o client ID em `shared/google-oauth-app.ts`; vazio, aparece desativada, como "em breve". O servidor é uma pasta compartilhada; trava, versão atual do mundo e perfis ficam em três documentos do Google, porque só a Docs API recusa a gravação de quem leu antes de outro gravar (`requiredRevisionId`). Os arquivos são gravados uma vez, com identificador próprio, e a versão nova só vale quando o documento passa a apontar para ela. O escopo é `drive` inteiro: com `drive.file` um amigo não lê o que o outro enviou. Sobras vão para a lixeira depois de um dia; ao tirar um membro, o que ele enviou é copiado antes para o dono. Tudo passa pelo contrato `main/group-storage` |
| Mudar de lugar | "Guardar em", só para o dono, copia mundo, backups e mods para um lugar novo com a trava na mão, lê tudo de volta e só então troca a trava antiga por uma que nunca vence e diz para onde o servidor foi (`movedTo`). Versões antigas veem alguém hospedando e não gravam mais; as novas seguem sozinhas e pedem entrada ao dono. O lugar antigo fica como estava; operadores são escolhidos de novo (`main/group/move-group.ts`, `copy-group.ts`) |
| Membros | Entrada por código de convite (`ggh2.`, leva repositório, rede e senha do Radmin) ou pela lista de servidores vistos na rede; o dono aceita o pedido. Operadores (`operators` nas configurações) mudam mods, versão e mundo. Comandos do jogo são à parte (`main/group/stored-command-access.ts`, em "Comandos no jogo"): sempre, só ao hospedar (o padrão) ou nunca, na LAN e no dedicado. Só o dono muda; a pessoa é reconhecida pelo nick do perfil dela, e quem nunca teve escolha não perde o que recebeu no jogo |
| Interface | Primeiro acesso: entrada na conta (com o aviso do EULA; o nick vem do jogo) e, se faltarem, Radmin e pasta do Minecraft. Sem servidor, a tela inicial tem o avatar e os blocos de criar e entrar. Com servidor, barra lateral com um item por servidor e os botões "Criar" e "Entrar"; o servidor abre as telas Servidor, Mundo, Mods e Membros; Ajustes pelo avatar |
| Branch `main` | `world/` + arquivos do servidor + `glub-glub-host.json` (versão, rede, `online-mode`). Um commit sem pai a cada envio, sem histórico |
| Branch `lock` | `host.json`, a trava: só um hospeda por vez. Hora vem do GitHub; velha após 20 min, ou 2 h se o PC ainda deve o mundo |
| Branch `players` | Nick e foto de cada membro, e `command-access.json` (comandos no jogo): fora do `main` para mudar com o servidor aberto, sem impedir o envio do mundo |
| Branches `backup-*` | Cópias antes de trocar ou apagar o mundo |
| Mundo local | `<saves do Minecraft>/<nome do servidor>`; servidor roda com `--universe` e `--world` |
| Ajustes do servidor | PvP e distâncias em `serverOptions` do servidor; aplicados no `server.properties` ao abrir. As opções avançadas do dedicado (`shared/server-properties.ts`) guardam no grupo só o que foi escolhido; sem escolha, vale o `server.properties` de quem hospeda e a tela mostra o valor em uso. O que o app define no dedicado sempre aparece ali. A memória fica em cada PC. As vagas são as mesmas na LAN e no dedicado (20 sem escolha), porque o jogo não deixa mudar as da LAN. Voar, monstros, animais e tirar quem está parado também valem na LAN, só se alguém escolheu (`agent/LanRules.java`; quem hospeda nunca é tirado, porque fecharia o mundo). As outras o jogo fixa na LAN ou já tem nas opções dele, e ficam só no dedicado. Dificuldade e modo de jogo são os do mundo: mudam no jogo, e o dedicado abre com os do `level.dat`. Na LAN, o app nunca muda por conta própria o que o jogador controla no jogo (dificuldade, modo de jogo, visão, simulação, configs dos mods). Só age no que o jogo não oferece, como o PvP e as vagas, ou numa opção que alguém ligou no app |
| Ajustes do jogador | Com nenhum jogo aberto, a pasta jogada por último passa teclas, configs e mapas às outras cópias do pack (`main/mods/player-settings.ts`); mapas e itens salvos mais novos nunca são trocados por mais velhos; o que um jogo grava sobre a própria configuração inicial (ex.: `setupDoneFor` do Linggango) fica naquela pasta (`main/mods/folder-marks.ts`); o substituído fica em `glub-glub-backup`. Antes disso, o que Xaero e JEI guardaram em cada endereço do servidor (pastas reconhecidas pelo nome na lista e pelo id do mundo) é somado em `localhost`, sem apagar nada (`main/mods/server-data.ts`). Waypoints do Xaero e favoritos do JEI são os mesmos no servidor e na LAN, remoções inclusive (mais da metade sumindo de uma vez, acima de 3, é tratada como arquivo trocado ou cortado e volta) (`main/mods/shared-marks.ts`, com os jogos fechados); outro mod que guarde por lugar precisa entrar nessa lista. |
| Desempenho do servidor | Sem escolha do grupo, o dedicado usa o padrão do Minecraft (10/10): o valor bom depende do PC, da qualidade desejada e de quantos jogam, e o app não escolhe outro. A LAN usa as do jogo de quem hospeda: mods de visão distante tratam a visão do jogo como raio de detalhe completo, e impor outra derruba o FPS. O dedicado aguenta até 5 min preso num ciclo antes de se encerrar (`max-tick-time`), porque um HD ocupado passa do minuto normal do jogo. Os padrões de versões antigas (7/4, 7/7 e 20/12) só mudam se o servidor não marcou uma escolha com `areDistancesChosen`. Em combate, a antecipação pausa e a simulação adaptativa mantém a distância atual. A recuperação exige dez amostras leves por chunk. O backup local e o envio do mundo ocorrem ao encerrar, com uma cópia local por padrão. A sincronização por intervalo é experimental e vem desligada; o padrão é por evento. No dedicado, compressão de rede ausente ou desativada passa a 256 bytes. Flags G1, gravação assíncrona e salvamento de 5 min do jogo. Os atrasos do servidor vão para o `main.log` com a RAM livre, no dedicado e na LAN. |
| Entidades próximas | Valem os alcances do pack, no dedicado e na LAN. O que versões anteriores mudaram no ServerCore e no DoesPotatoTick volta ao original guardado em `glub-glub-backup`, com o jogo fechado, se ninguém mexeu depois (`main/session/minecraft/entity-ticks.ts`). |
| Cancelar a abertura | A tela responde na hora. Se só os mods carregavam (o mundo não abriu e nada era devido), não há backup nem envio. A trava é solta em até 3 s de espera; depois disso, em segundo plano. As configurações do pack só vão ao servidor quando mudam. |
| Origem do pack | O que o próprio app pôs na pasta (`glub-glub-copied.json`) não conta como mudança do pack nem entra nele ao republicar. Se uma versão antiga juntou, o app separa sozinho ao abrir e a cada 10 min, sem servidor aberto. |
| Iniciar o pack | O botão do launcher já inicia a cópia do pack jogada por último nele: Prism por `--launch <instância>`, CurseForge pelo link `curseforge://launch-game` (não documentado). O launcher oficial só abre (`main/launcher/start-pack.ts`). |
| LAN pelo Multijogador | O mundo aparece na lista como um servidor aberto antes de alguém abri-lo: com o jogo no menu, o agente responde à lista só neste PC (`agent/LanListing.java`) e solta a porta antes de o mundo ir para a rede. Todo caminho para um servidor, de qualquer mod, passa pela `ConnectScreen`: se o endereço leva a este jogo, o agente cancela a conexão e abre o mundo como o Um jogador faria, ou devolve o dono ao mundo que ele deixou aberto (`agent/LanDoor.java`). Com o mundo aberto sem o dono, entrar em outro servidor é recusado, porque encerraria a partida de todos. Só o jogo que recebeu o mundo o oferece; em outro jogo aberto, a conexão é recusada com o motivo |
| LAN sem o dono no mundo | Sair para o menu não fecha o mundo: só no instante da saída, avisado pelo próprio Forge, o agente tira o dono do servidor (e a cópia do personagem dele do level.dat) e o jogo deixa de esperar o fim (`agent/LanStay.java`). Enquanto joga, ele continua dono, porque o jogo o isenta de checagens de movimento. Um jogador, ou o servidor na lista do Multijogador, volta ao mundo pela conexão interna. Entrar em outro mundo ou o app sumir encerra e salva: o Forge renumera os blocos do jogo inteiro a cada outra conexão. Quem espera o servidor fechar na thread do jogo usa a espera do próprio jogo, que segue atendendo tarefas. |
| Mods quando o dono sai | Jogador e servidor dividem o mesmo programa. Avisado de que o jogador saiu, um mod apaga dados que o servidor ainda usa (o Bigger Stacks esquecia os limites de pilha: itens cortados e ninguém novo entrava). Por isso os mods só recebem o aviso de saída quando o mundo acaba de verdade; quem volta encontra tudo como estava. Vale para qualquer mod, sem lista de nomes (`agent/ModListeners.java`). O Forge guarda a lista de ouvintes de dois jeitos conforme a versão (eventbus 6.0.5 e 6.2.33, a do Forge 47.4.20); o Prism mantém as duas no disco, então confira qual o jogo usa antes de testar contra ela. Com o dono fora, um mod que falhe nos avisos de cada quadro é calado até ele voltar. Não alcança mod que descubra a saída por conta própria, sem o aviso do Forge. |
| Host fecha o Minecraft | Com a LAN aberta, qualquer pedido de fechar (X, Alt+F4, barra de tarefas, Sair do jogo, botão de mod) só esconde a janela, e o servidor segue no mesmo programa (`agent/LanHide.java`): sem desenhar, sem som, 10 voltas por segundo. Todos passam pelo encerrar do próprio jogo, e é lá que o agente segura, sem avisar os mods, porque JEI e outros se desmontam nesse aviso. Matar o processo (Gerenciador de Tarefas, Matar do Prism, travamento, falta de luz) derruba o servidor, que mora nele; o app envia o último salvamento. O Windows não esconde janela em tela cheia exclusiva, então ela sai antes e volta depois. O app sabe por `isGameHidden`; "Voltar ao jogo" mostra a janela e reentra no mundo. Ir ao launcher faz o mesmo: para ele o jogo segue aberto e não abre outro, então o jogo escondido, sem processo a mais, volta quando o jogador clica numa janela do programa que o abriu e continua nele (`agent/LauncherWatch.java`, `agent/WindowsDesktop.java`). Só passar pelo launcher, fechá-lo ou minimizá-lo não conta. Launcher que roda no mesmo Java do jogo, ou que já tinha se fechado quando a LAN abriu, não é reconhecido; o que se fechou perde o jogo de vista e abre outro, que entra pelo Multijogador; Parar salva e fecha o jogo de vez. Qualquer falha ao esconder fecha o jogo como sempre. A memória do jogo continua ocupada. |
| Java do servidor | A otimização completa do Java é adiada em 4 vezes (`server-arguments.ts`): 80 s para 64 s na abertura, com 25% menos processador; imitando 4 núcleos, o ganho foi pequeno. Medido e sem ganho: `-Xms`, adiar 10 vezes. |
| Envio do mundo | Uma região (`.mca`) muda em poucos setores de 4 KB, e só eles viajam. No GitHub o app fala o protocolo do próprio Git (`github/publish-version.ts`, `git-pack/`): um pedido com as diferenças, as pastas e o commit, recusado se o ramo andou. O mundo guardado continua igual, então versões antigas do app leem e enviam como sempre; uma queda é tentada de novo pelo Git; se ele recusar, vai pela API. O que cada região tinha fica em `sector-maps.bin`; sem ele, ou estragado, ela vai inteira uma vez. Medido em 22/12/2026 com 61 MB de regiões: 16 s pela API, 6 s pelo Git |
| Download do mundo | Cada envio deixa um remendo por região no ramo `patches`, feito de cópias do que acabou de subir, por isso não pesa. Quem está até 6 envios atrás baixa só os remendos, conferidos pelo sha; o resto vem inteiro, 12 arquivos por vez. Terreno novo não encolhe |
| Mundo no Google Drive | Os remendos ficam junto do arquivo inteiro, até 8 ou metade do tamanho dele; os arquivos pequenos vão juntos em pacotes de 4 MB, porque cada pedido ao Drive leva cerca de 1 s (`google-drive/drive-blobs.ts`) |
| Backup local | O que não mudou desde o backup anterior ganha só um segundo nome no disco (link físico), sem copiar de novo; copiar o mundo inteiro levava de 44 a 65 s |
| Velocidade da abertura | Levar ajustes e mapas de um launcher aos outros não segura a abertura: num HD, só listar os arquivos passa de 1 min. Roda à parte, teclas e waypoints primeiro, e nem começa se ninguém jogou desde a última vez (carimbo em `glub-glub-settings.json`). Mods e Radmin são preparados juntos; arquivos iguais com outra data têm a data acertada para não serem relidos; da pasta do servidor só se listam os arquivos da raiz. |
| Jogos abertos | Perguntar ao Windows abre um PowerShell (~0,5 s de processador). Com um jogo aberto, a resposta vale até ele fechar ou por 1 min (`listOpenGames`, `main/mods/running-games.ts`); ninguém consulta por fora dela. |
| Mapas por endereço | Só os endereços que o próprio app usou para o servidor (os da lista dele, Radmin e este PC) vão para `localhost`. O número do mundo sozinho não prova nada: uma cópia em outra host tem o mesmo (`main/mods/server-data.ts`). |
| Configurações do pack | Uma versão nova do pack só troca em `config`, `resourcepacks` e `shaderpacks` o arquivo que o próprio pack mudou desde a última entrega (`shippedExtras`), guardando o do jogador em `glub-glub-backup` e mantendo as marcas da pasta, como a da configuração inicial. Favoritos do JEI nunca são trocados. |
| Mundo em LAN | `session/lan`: o jogo do anfitrião abre o mundo na porta 25565 por um agente Java nosso (`agent/`), que o app carrega no jogo já aberto com o Java do próprio jogo ou, se esse não tiver `attach.dll` (o do CurseForge não tem) ou recusar, com um Java mínimo do app (`jlink` no build, em `lan-attacher`; o build de release precisa de um JDK com jmods); o motivo de cada recusa vai para o log, sem mod nenhum, e que fala com o app por um soquete local com senha de uso único O mundo só vai para um jogo depois que o agente está dentro dele: aberto sem o agente, o anfitrião jogaria com o personagem da conta. O jar é copiado para os dados do app antes de entrar no jogo, para não travar a atualização Jogos sem `--gameDir` são achados pela classe de entrada do launcher (Prism, MultiMC e derivados) e a pasta vem do próprio agente. No CurseForge, os passos de servidor do Forge saem do perfil, que senão não abre (só Forge 1.20.1: os nomes internos mudam com a versão). O build compila o agente e precisa de um JDK 17 (`scripts/build-lan-agent.mjs`); a trava, o envio e os mods são os do servidor. Em "Por nick", o agente faz o jogo abrir o mundo com o UUID do nick que o jogo usa, o mesmo do servidor (se não conseguir, tira o anfitrião do mundo), então tudo o que os mods guardam por jogador é igual nos dois modos; o Minecraft recusa mundo atrás de atalho, então a pasta de verdade vai para os saves do jogo aberto por último (ou jogado por último) e volta ao sair; no lugar fica uma junção para o app e um bilhete `<mundo>.lan.json`, que traz o mundo de volta na próxima olhada se o app ou o PC caírem (`session/lan/lan-world-place.ts`). Só recebem o mundo os jogos com todos os mods do servidor e abertos depois da última mudança nos mods; o app segue procurando jogos abertos depois do clique. Cópia antiga do mundo com o mesmo nome vai para `Mundos antigos (Glub Glub)`. O mundo não é enviado enquanto um jogo o tiver aberto |
| Rota reserva | O servidor leva o mod e4mc (`main/setup/relay-mod.ts`), que dá um endereço público sem conta; o app de quem entra usa o Radmin e só troca para a reserva se o Radmin falhar ou ela for bem mais rápida; os dois são medidos juntos, um pico isolado não troca e o app só volta ao Radmin depois de duas respostas seguidas (`main/session/route-choice.ts`). Pela reserva só entra nick de membro; se o servidor não abrir com o mod, abre sem ele |
| Fechar de outro PC | Dono e operadores veem "Fechar servidor" quando outra pessoa hospeda: o pedido vai na trava do servidor, o PC que hospeda a lê a cada 15 s, confere nas configurações do servidor quem pediu e fecha como no "Parar", sem desistir do envio do mundo. Só funciona se quem hospeda já tem essa versão |
| Ponte | "Conexão adaptativa" na tela: troca de rota sozinha, ligada por padrão; o dono do servidor desliga na aba Servidor (vale ao abrir o servidor). O jogo de quem entra se liga ao app no próprio PC (porta 25565, ou 25570 se ocupada; o endereço é `localhost` para todos, porque os mods guardam os dados por endereço), que mantém ao mesmo tempo o Radmin (porta 25566 do host) e um túnel do Pinggy, e usa o que chegar primeiro; só o tráfego leve vai em dobro, até 16 KB por segundo, para não lotar o upload do host; se um cai, segue pelo outro, e sem nenhum religa e continua do byte em que parou (`main/bridge`). O túnel usa o SSH do Windows com chave própria, identidade do servidor fixada e tudo cifrado com a chave daquela abertura, publicada na trava do servidor; é renovado antes de expirar. O endereço de origem 127.x carrega o IP do Radmin de quem entrou. Com um host sem a ponte, a conexão só é repassada a ele |
| Multijogador | O app grava "Nome (Glub Glub)" no `servers.dat` das pastas do jogo que encontra (Minecraft, Prism, CurseForge, outros launchers e jogos já vistos abertos), sem tocar nas outras entradas; ao sair ou renomear o servidor, remove a antiga; endereço reserva que parou de responder sai sozinho (`session/minecraft/server-list.ts`). O "Copiar endereço" dá o IP do Radmin |
| Primeira consulta à trava | A lista já consulta os servidores antes da seleção. Ao abrir, a tela mantém o último estado conhecido e bloqueia as ações até confirmar a trava. Se a consulta falhar, o carregamento termina e a consulta é repetida em segundo plano |
| Rede | Radmin VPN, instalado por cada um. O app entra na rede (o dono cria) por macro de UI Automation: `main/setup/radmin-macro.ps1`, que acha os elementos por classe e posição. EasyTier removido: o nó público saiu do ar |
| Mods | Lista em `glub-glub-host.json`. Download do Modrinth ou do CurseForge; o que não está lá vai para a release `mods` do repositório do servidor. Forge ou Fabric. Mods avulsos (`isAdded`) sobrevivem à troca do pack |
| Pasta com mods | `servers\<dono>\<servidor>\.glub-glub-host\game`: mods, config e `saves` do servidor, usada por um perfil no launcher oficial. Com Prism no PC, há também uma instância `glub-glub-<dono>-<servidor>` com cópia dos mods; com o CurseForge e sem perfil do jogador que já tenha o pack, um perfil na pasta que ele estiver usando, sem mexer nos outros (Fabric só se o CurseForge já tiver outro perfil com o mesmo loader). Cópias do pack em outros launchers (80% ou mais dos mods, reconhecidos pelo nome ou pelo conteúdo) recebem só os mods, sem trocar o loader (`main/mods/launcher-copies.ts`) |
| Configs do servidor | O dedicado copia `config`, `defaultconfigs`, `kubejs` e `scripts` da pasta de jogo do app (`copyModsToServer`), onde `config` já pode ser a do jogo aberto por último (`player-settings.ts`). Na LAN valem as pastas do jogo de quem hospeda. A instância própria do jogador recebe só os mods do servidor; mods a mais dela continuam ligados |
| Memória do jogo | Perfil criado pelo app nasce com metade da RAM, de 2 a 8 GB. Depois disso, memória e argumentos do Java são do jogador, e a sincronização os preserva. Na instância própria do jogador o app não mexe. Na LAN, jogo e servidor dividem essa memória |
| Sync | Por evento (abrir o app, trocar de servidor, hospedar); por intervalo é experimental e vem desligada. Antes do mundo, atualiza os mods; só sobem arquivos alterados. Conflito vira "Nome (cópia data)" em `saves` |
| Backups locais | Na pasta do servidor ou, se o jogador escolher em Mundo, em `Glub Glub Backups/<dono>-<nome>`; os antigos ficam onde estavam. A cópia só ganha o nome final quando está completa. Após um novo backup, parciais marcados pelo app há pelo menos 24 h e sem trava são removidos |

Dados locais em `%APPDATA%\glub-glub-host`: `profile.json`, `logs\main.log` (erros do app), `runtime\`, `servers\<dono>\<servidor>\`.

## Onde está cada coisa (`src/`)

- `shared/contract.ts`: contrato entre main e renderer. Método novo passa por `contract.ts`, `ipc-channels.ts`, `preload/index.ts` e `main/ipc/register-ipc.ts`.
- `main/session/`: fluxo abrir/parar (`play-session.ts`), trava (`host-lease.ts`), sync em segundo plano (`auto-sync.ts`, `sync-pass.ts`), envio do mundo (`world-delivery.ts`).
- `main/git-pack/`: formatos do Git e do remendo, sem rede. `main/group-storage/`: contrato dos dois lugares de guardar.
- `main/sync/`: baixar e enviar (`pull-files.ts`, `push-files.ts`, coordenados por `world-sync.ts`), decisão (`sync-decision.ts`), backups.
- `main/group/`: criar servidor, importar e trocar mundo, membros. `main/github/`: API.
- `main/mods/`: publicar, instalar, avulsos (`added-mods.ts`), mods do PC (`pc-mods.ts`), loader e perfil do launcher.
- `main/setup/`: Java, `server.jar`, Radmin. `main/world/`: pasta `saves`, `level.dat`.
- `agent/` (fora de `src/`): agente Java da LAN, que também entra no servidor dedicado quando o grupo liga a simulação adaptativa ou a antecipação de terreno (`main/session/server-tuning.ts`; só em Forge 1.20.1). `LanAgentLoader.java` carrega cada versão separada, para o app atualizado trocar o agente de um jogo já aberto; o nome dessa classe e o formato dos argumentos dela não mudam. `GlubLanAgent.java` fala com o app, `GameLoop.java` ouve o laço do jogo, `LanStay.java` mantém o mundo sem o dono, `LanHide.java` esconde a janela, `ModListeners.java` decide o que os mods ouvem, os demais cuidam de carga e terreno. Os testes rodam no build; `agent/fakes/` imita as classes do jogo.
- `renderer/src/`: `screens/`, `components/` (CSS junto), `styles/tokens.css`. Troca de tela: `ScreenFrame` faz o fade, e o estado que troca a tela muda dentro de `startTransition`; fases de uma mesma tela levam `key`. O que chega depois numa tela aberta: grupos, linhas e botões já entram pelo `styles/motion.css`; o resto usa `motion-reveal`, e texto que troca leva também `key`. Linha que pode ser removida vai dentro de `RemovalSlot`.

## Invariantes: não quebrar

- Nunca sobrescrever um mundo novo com um velho: todo envio confere se `main` ainda é o `baseCommit`.
- Nunca enviar sem `level.dat`: apagaria o mundo real.
- Nunca descartar mudança local sem backup ou cópia.
- `main` contém sempre `glub-glub-host.json`.
- Mods nunca entram no `main`.
- O token só vai para os arquivos do próprio servidor, nunca para outro endereço da lista de mods.

## Verificação do Forge

O app confere a versão e os arquivos de cliente que o instalador do Forge identifica por SHA-1. Se faltarem ou estiverem corrompidos, tenta reinstalar. No CurseForge, preserva o perfil se não conseguir validar a instalação. No Prism, aproveita a pasta .minecraft existente quando não há uma pasta minecraft.

## Limpeza automática

- O app verifica a cada 30 minutos e espera seis horas entre limpezas. Se estiver em uso, tenta depois. Só remove temporários reconhecidos com pelo menos 24 horas. Se faltar informação de algum servidor, mantém as versões de Java e servidor.
- A limpeza periódica deixa de fora mundos, playerdata, backups do mundo e a área de envio. A sincronização libera a cópia de trabalho ao terminar a tentativa de envio, mesmo se falhar. O próximo envio prepara outra cópia.
- Nos backups de ajustes e marcas, mantém a primeira cópia, as cinco versões mais recentes, a última semana e todo conteúdo distinto. Preserva as pastas de unificação.
- Mods idênticos do servidor e dos perfis gerenciados do servidor no mesmo disco podem compartilhar o arquivo por link físico. O app substitui por renomeação. Uma escrita externa direta pode atingir os outros nomes até a próxima verificação.

## Regras de toda solução

- Genérica: qualquer mod, launcher, perfil padrão ou personalizado e PC. Sem mod de terceiro.
- Sem atrito: nenhum passo manual novo para quem joga.
- Correção automática: tentar outro caminho antes de pedir algo à pessoa, e registrar o motivo no log.
- Nunca deixar alguém com personagem, inventário ou waypoints errados ou perdidos.
- Dizer no relatório o que ainda não cumpre uma regra e o que só foi testado em simulação.

## Bugs abertos, por prioridade

1. **Criar servidor não mostra progresso** (`IMPORT_LISTENER.onProgress` é vazio).
2. **Trocar de conta mantém os servidores da conta anterior** (a confirmar): o log mostra 404 repetidos depois da troca.

## Nunca testado na prática

- Google Drive: login, trava, envio e mudança de lugar só rodaram contra um Google simulado.
- Radmin entre 2 PCs em redes diferentes com esta versão.
- Presença online dos membros.
- Perfil criado pelo app aberto no CurseForge.
- LAN com outra pessoa jogando. Sozinho, pelo Prism, funcionou em 21/12/2026 com o Linggango 6.6.9 (Forge 47.4.20), assim como o dedicado.
- LAN sem o dono com um amigo dentro, e pelo CurseForge. Sozinho, pelo Prism, funcionou em 22/12/2026 com o Linggango 6.6.9: Alt+F4 em tela cheia, menu, Exit do pacote, Voltar ao jogo e Parar escondido.
- Mundo em LAN pelo CurseForge, e o link do CurseForge que inicia o pack.
- LAN pelo Multijogador: voltar ao mundo pela lista, trocar de jogo aberto e trazer o jogo de volta pelo launcher. Abrir o mundo pela lista, com o agente trocado sem reiniciar o jogo, funcionou em 23/12/2026 no Prism com o Linggango 6.6.9.
- Entrada no Multijogador e cópia de mods em launchers além do oficial (CurseForge, Modrinth, ATLauncher, GDLauncher).
- Auditoria de segurança: adiada.

## Diagnóstico de chunks

Enquanto hospeda localmente, use **Ajustes > Diagnosticar chunks** e explore por 60 segundos. Clique em **Marcar travada** logo após o engasgo. Em **Abrir registros**, a pasta `JFR-*` contém `chunks.jfr` e `resumo.txt`. Compare uma passagem por terreno conhecido com outra por terreno novo.

No resumo, procure “Travada marcada” e compare os segundos anteriores em UTC. A linha do tempo mostra geração, CPU, médias de tick, pausas de GC e esperas de pelo menos 50 ms nas threads de servidor e renderização reconhecidas. Uma espera pode ser normal. A marca registra o clique, não o início exato da travada.

Na LAN compatível, p95 e p99 usam os ticks individuais recuperados do histórico do jogo. O pico de cada lote tem a hora de recebimento. No dedicado, use as médias do JFR. A ponte mede por segundo os caminhos conectados, bytes escritos entre amostras e a fila de confirmações. Uma rota aberta pode estar ociosa. Conexões externas à ponte não entram nesses dados.

O app usa o PID do processo dedicado ou do jogo que abriu a LAN. A JVM precisa aceitar `jcmd` e oferecer JFR. A coleta é manual e pode ter custo. Eventos de geração ausentes não provam que a geração foi rápida. A gravação pode conter dados locais. Revise o resumo antes de compartilhá-lo.

O resumo conta posições únicas por dimensão em NOISE e FULL. A média usa toda a janela programada, inclusive períodos parados. O pico usa segundos UTC. Se as amostras de CPU não cobrirem a janela, o relatório omite a média. Se o JFR indicar perda de dados, omite as taxas. Essas verificações não detectam toda captura incompleta. FULL não mede entrega ou renderização.

## Verificar e publicar

```
npm test
npm run typecheck
npm run build
```

Publicar: subir `version` no `package.json`, commitar, enviar `main` e a tag `vX.Y.Z`. O GitHub Actions monta o instalador em uns 5 a 10 min; conferir se a release tem `.exe` e `latest.yml`. Os apps instalados se atualizam sozinhos.
