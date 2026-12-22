# Glub Glub Host

Jogue o mesmo mundo de Minecraft Java com amigos, sem alugar servidor: quem estiver disponível abre o mundo no próprio PC.

**[Baixar para Windows](https://github.com/ZarifDev/glub-glub-host/releases/latest)**: pegue o arquivo que termina em `.exe`.

## Instalar

Você precisa de Windows 10 ou 11, Minecraft Java e uma conta no GitHub (gratuita).

1. Abra o arquivo baixado. Se o Windows avisar que o editor é desconhecido, clique em **Mais informações** e **Executar assim mesmo**.
2. No app, clique em **Entrar com GitHub** (ao continuar, você aceita o EULA do Minecraft), depois em **Entrar**, e confirme no GitHub o código mostrado.
3. Escolha o seu nick do Minecraft.
4. Se o app pedir o Radmin VPN, clique em **Baixar Radmin**. É ele que liga os PCs do grupo.

## Montar o grupo

Cada grupo aparece na barra lateral, onde também ficam os botões **Criar** e **Entrar**.

**Se você vai criar:**

1. Clique em **Criar** (na primeira vez, **Criar grupo**).
2. Copie o código de convite e mande aos amigos.

**Se você foi convidado**, clique em **Entrar** e escolha um caminho:

- **Entrar com código:** cole o código recebido.
- **Grupo na lista:** se o dono estiver online na rede do Radmin, o grupo aparece na própria tela.

O dono aceita o pedido. Ele também pode convidar pelo login do GitHub, em **Membros**.

## Jogar

**Ninguém hospedando? Abra você:**

- **Ligar Servidor:** roda um servidor à parte do seu jogo. Leva mais para abrir e usa mais memória.
- **Abrir LAN:** o servidor roda dentro do seu próprio jogo, sem um segundo programa. Depois de clicar, entre no mundo por **Um jogador**. Só para grupos em Forge 1.20.1.

Nos dois, você pode sair e os outros continuam. Na LAN, fechar o Minecraft, pelo X, Alt+F4 ou menu, só esconde a janela: use **Voltar ao jogo** no app para voltar e **Parar** para encerrar de vez. Enquanto escondido, o jogo segue ocupando memória. Não encerre o Minecraft pelo Gerenciador de Tarefas: isso derruba o servidor.

**Alguém já hospedando?** Deixe o app aberto e, no Minecraft, vá em **Multijogador** e escolha **Nome do grupo (Glub Glub)**.

**Terminou de hospedar?** Clique em **Parar** e espere o envio do mundo antes de fechar o app.

## Sincronização

**Por evento**, o padrão, confere o grupo ao abrir o app, trocar de grupo, hospedar ou detectar uma mudança de anfitrião. Enquanto outra pessoa hospeda, você joga no servidor dela. A cópia local é atualizada depois que o anfitrião termina o envio. As verificações por intervalo são **experimentais**: escolha um em **Servidor > Sincronização de mundos** só se precisar.

Na LAN, aguarde o app mostrar o nome do mundo. Se o jogo já estava aberto, reabra **Um jogador** para atualizar a lista. O nome do mundo pode ser diferente do nome do grupo.

## Desempenho

Grupos novos começam com **20 chunks de visão e 12 de simulação**. Mobs fora da simulação ficam parados, mesmo visíveis. Mude os dois valores em **Servidor > Desempenho**: menos chunks pesam menos no PC de quem hospeda. A mudança vale na próxima abertura do servidor ou da LAN.

## Deu errado?

| O que aparece | O que fazer |
|---|---|
| Pasta do Minecraft não encontrada | Abra o Minecraft uma vez ou escolha a pasta em **Ajustes** |
| O grupo não está no Multijogador | Deixe o app e o Radmin abertos e reabra a tela Multijogador |
| Outro erro | Veja **Ajustes > Abrir registros** |

## Desenvolvimento

```
npm ci
npm run dev
```

Verificação: `npm test`, `npm run typecheck`, `npm run build`. Instalador local: `npm run dist`.

Em um fork, ponha o Client ID de um OAuth App com **Device Flow** em `src/main/github/oauth-app.ts`.

[Arquitetura](CONTEXTO.md) · [Regras](AGENTS.md)
