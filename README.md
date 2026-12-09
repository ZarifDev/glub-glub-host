# Glub Glub Host

Servidor de Minecraft Java compartilhado entre amigos por uma rede virtual própria (EasyTier, embutido). Não há host fixo: quem clica em Jogar hospeda, se ninguém estiver hospedando.

## Instalar

Baixe o `GlubGlubHost-Setup` na aba Releases e execute. O app se atualiza sozinho pelas Releases. Na primeira vez, o Windows pede permissão (UAC) para liberar o firewall.

## Usar

- **Entrar:** cada jogador entra com a própria conta GitHub (código exibido no app, confirmado em github.com/login/device).
- **Criar grupo:** escolha um repositório privado novo ou existente e a versão do Minecraft. Dá para importar um mundo. O app gera a rede do grupo; nome e segredo ficam no `glub-glub-host.json` do repositório.
- **Entrar no grupo:** o dono adiciona seu login do GitHub no app; cole o código de convite ou peça para entrar e o app entra no grupo sozinho.
- **Jogar:** com o servidor livre, o app baixa o mundo, hospeda e envia o mundo de volta ao parar. Com alguém hospedando, o app mostra `localhost:25570` para colar em Multijogador; o endereço não muda quando o host muda.
- **Nó público:** a rede usa `public.easytier.top` para os membros se acharem. Para usar um nó próprio, o dono põe `"peers": ["tcp://seu-no:11010"]` em `network` no `glub-glub-host.json`.

Grupos criados antes da rede própria continuam pelo Radmin VPN até o dono abrir o app, que gera a rede.

## Como o mundo fica seguro

- O mundo vive no branch `main` do repositório; a trava (`host.json` no branch `lock`) diz quem hospeda e é renovada a cada 5 minutos.
- O envio só acontece se o `main` ainda estiver no commit que o host baixou. Um envio que falha é repetido sozinho, e a trava fica marcada para ninguém assumir antes.
- Antes de cada envio final e antes de substituir um mundo não enviado, o app guarda uma cópia local (as 3 últimas).

## Desenvolvimento

```
npm i
npm run fetch:easytier
npm run dev
```

`fetch:easytier` baixa o EasyTier oficial, confere o sha256 e põe `easytier-core.exe`, `easytier-cli.exe` e `Packet.dll` em `resources/easytier/` (fora do Git). O workflow de release roda o mesmo script antes do build.

`npm test`, `npm run typecheck` e `npm run build` verificam o projeto. `npm run dist` gera o instalador local.

### Login do GitHub (uma vez, pelo dono do app)

Registre um OAuth App em GitHub > Settings > Developer settings > OAuth Apps, marque **Enable Device Flow** e ponha o Client ID em `src/main/github/oauth-app.ts`. O Client ID não é segredo.

## Licenças de terceiros

O [EasyTier](https://github.com/EasyTier/EasyTier) é LGPL-3.0. O app distribui os executáveis oficiais sem modificações e os roda como processo separado; o instalador leva os textos da LGPL-3.0 e da GPL-3.0 e o link do código-fonte em `resources/easytier/`.
