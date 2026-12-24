# Glub Glub Host

Jogue o mesmo mundo de Minecraft Java com amigos, sem alugar servidor: quem estiver disponível abre o mundo no próprio PC.

**[Baixar para Windows](https://github.com/ZarifDev/glub-glub-host/releases/latest)**: pegue o arquivo que termina em `.exe`.

## Instalar

Você precisa de Windows 10 ou 11, Minecraft Java e uma conta no GitHub ou no [Google](#google-drive) (gratuitas).

1. Abra o arquivo baixado. Se o Windows avisar que o editor é desconhecido, clique em **Mais informações** e **Executar assim mesmo**.
2. No app, clique em **Entrar com GitHub** (ao continuar, você aceita o EULA do Minecraft), depois em **Entrar**, e confirme no GitHub o código mostrado. Com o Google, permita o acesso no navegador.
3. Escolha o seu nick do Minecraft.
4. Se o app pedir o Radmin VPN, clique em **Baixar Radmin**. É ele que liga os PCs do servidor.

## Montar o servidor

Cada servidor aparece na barra lateral, onde também ficam os botões **Criar** e **Entrar**.

**Se você vai criar:**

1. Clique em **Criar** (na primeira vez, **Criar servidor**).
2. Digite o nome, escolha as opções e os mods e clique em **Salvar**. Em **Membros**, dá para convidar quem já joga em outro servidor seu ou qualquer pessoa pela conta.
3. Para os outros, copie o código de convite no botão do canto e mande.

**Se você foi convidado**, clique em **Entrar** e escolha um caminho:

- **Entrar com código:** cole o código recebido.
- **Servidor na lista:** se o dono estiver online na rede do Radmin, o servidor aparece na própria tela.

O dono aceita o pedido.

## Google Drive

O mundo, os backups e os mods podem ficar no Google Drive em vez do GitHub.

- **Servidor novo:** escolha em **Guardar em**, ao criar.
- **Servidor que já existe:** o dono muda em **Mundo > Guardar em**. Cada membro precisa de uma conta de lá e de um novo aceite, e os operadores são escolhidos de novo. O lugar antigo continua com a cópia daquele dia.
- **Acesso:** o app pede o Drive inteiro, porque com menos um amigo não lê o que o outro enviou. Se o Google mostrar um aviso, clique em **Avançado**.

## Jogar

**Ninguém hospedando? Abra você:**

- **Ligar Servidor:** roda um servidor à parte do seu jogo. Leva mais para abrir e usa mais memória.
- **Abrir LAN:** o servidor roda dentro do seu próprio jogo, sem um segundo programa. Depois de clicar, abra o Minecraft, vá em **Multijogador** e entre em **Nome do servidor (Glub Glub)**. O mundo também abre por **Um jogador**. Funciona com ou sem mods, em Forge, NeoForge, Fabric ou Quilt.

Nos dois, você pode sair e os outros continuam. Na LAN, fechar o Minecraft, pelo X, Alt+F4 ou menu, só esconde a janela: para voltar, clique em jogar no launcher ou use **Voltar ao jogo** no app, e **Parar** para encerrar de vez. Enquanto escondido, o jogo segue ocupando memória. Não encerre o Minecraft pelo Gerenciador de Tarefas nem pelo launcher: isso derruba o servidor.

**Alguém já hospedando?** Deixe o app aberto e, no Minecraft, vá em **Multijogador** e escolha **Nome do servidor (Glub Glub)**.

**Terminou de hospedar?** Clique em **Parar** e espere o envio do mundo antes de fechar o app.

## Sincronização

**Por evento**, o padrão, confere o servidor ao abrir o app, trocar de servidor, hospedar ou detectar uma mudança de anfitrião. Enquanto outra pessoa hospeda, você joga no servidor dela. A cópia local é atualizada depois que o anfitrião termina o envio. As verificações por intervalo são **experimentais**: escolha um em **Servidor > Sincronização de mundos** só se precisar.

Na LAN, aguarde o app mostrar **Abra Multijogador**. Se a tela já estava aberta, volte ao menu e entre nela de novo para atualizar a lista.

## Desempenho

Sem escolha sua, o servidor dedicado abre com o padrão do Minecraft: **10 chunks de visão e 10 de simulação**. O valor certo depende do PC e de quantas pessoas jogam: menos chunks pesam menos para quem hospeda, e mobs fora da simulação ficam parados, mesmo visíveis.

- **Servidor > Avançado:** o que só o dedicado tem, como visão, simulação, memória e rede. A memória vale só para o seu PC; o restante, para quem hospedar.
- **Vagas e regras:** valem para a LAN e o dedicado; as marcadas com "(Servidor dedicado)", só para ele. Na LAN, regra que ninguém escolheu fica como o jogo já faz.
- **Membros:** o dono escolhe quem pode usar comandos no jogo, também com o servidor aberto.
- **Na LAN:** valem a visão, a simulação e a dificuldade do jogo de quem hospeda.

- **Excluir:** no fim da aba Servidor ou com o botão direito na lista. **Excluir da lista** tira só do seu app. **Excluir por completo**, só para o dono, apaga o repositório ou a pasta do Drive e a rede do Radmin, e manda os arquivos do servidor neste PC para a lixeira. Quem entrou no GitHub numa versão antiga do app precisa entrar de novo uma vez.

As outras mudanças são feitas com o servidor fechado e valem na próxima abertura.

## Deu errado?

| O que aparece | O que fazer |
|---|---|
| Pasta do Minecraft não encontrada | Abra o Minecraft uma vez ou escolha a pasta em **Ajustes** |
| O servidor não está no Multijogador | Deixe o app e o Radmin abertos e reabra a tela Multijogador |
| Outro erro | Veja **Ajustes > Abrir registros** |

## Desenvolvimento

```
npm ci
npm run dev
```

Verificação: `npm test`, `npm run typecheck`, `npm run build`. Instalador local: `npm run dist`.

Em um fork, ponha o Client ID de um OAuth App com **Device Flow** em `src/main/github/oauth-app.ts`.

Para o Google Drive, a chave secreta fica numa função gratuita do Cloudflare Workers, nunca no app nem no repositório:

1. No Google Cloud, crie um cliente do tipo "Desktop app" e ponha o Client ID em `src/shared/google-oauth-app.ts` e em `google-login-relay/wrangler.toml`.
2. Em `google-login-relay`, rode `npx wrangler deploy` e depois `npx wrangler secret put GOOGLE_CLIENT_SECRET`, que pede a chave.
3. Ponha o endereço mostrado (`https://<nome>.workers.dev`) em `src/shared/google-oauth-app.ts`. Sem ele, o Google Drive aparece como "em breve".

[Arquitetura](CONTEXTO.md), [Regras](AGENTS.md) e [Privacidade](PRIVACIDADE.md)
