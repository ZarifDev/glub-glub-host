# Glub Glub Host

Servidor de Minecraft Java compartilhado entre amigos pela rede Radmin VPN. Não há host fixo: quem clica em **Abrir servidor** ou **Abrir LAN** hospeda, se ninguém estiver hospedando.

## Instalar

Baixe o `GlubGlubHost-Setup` na aba Releases e execute. É preciso ter o [Radmin VPN](https://www.radmin-vpn.com/) instalado. O app se atualiza sozinho pelas Releases.

## Usar

- **Entrar:** cada jogador entra com a própria conta GitHub (código exibido no app, confirmado em github.com/login/device).
- **Criar grupo:** escolha um repositório privado novo ou existente, a rede e a senha do Radmin e a versão do Minecraft. O app cria a rede. Dá para importar um mundo.
- **Entrar no grupo:** cole o código de convite (o dono copia em Membros). O app entra na rede do Radmin e o dono aceita o pedido.
- **Jogar:** o app entra na rede do Radmin sozinho. Com o servidor livre, ele baixa o mundo, hospeda e envia o mundo de volta ao parar. **Abrir servidor** roda um servidor à parte; **Abrir LAN** abre o mundo dentro do seu jogo, mais leve.
- **Multijogador:** o app põe o grupo na lista do jogo, como "Nome (Glub Glub)", nos launchers que encontra no PC. Entre por essa entrada: ela usa a troca automática de conexão. Ao sair ou renomear o grupo, a entrada antiga é removida.
- **Mods:** em Mods, o dono ou um operador escolhe um modpack do PC ou adiciona mods avulsos. Cada membro recebe os mods numa pasta própria do grupo, com um perfil no launcher oficial e, se houver Prism, uma instância nele. Cópias do mesmo pack em outros launchers também são atualizadas. No Forge, o instalador abre uma vez e pede um OK.

## Como o mundo fica seguro

- O mundo vive no branch `main` do repositório; a trava (`host.json` no branch `lock`) diz quem hospeda e é renovada a cada 5 minutos.
- O envio só acontece se o `main` ainda estiver no commit que o host baixou. Um envio que falha é repetido sozinho, e a trava fica marcada para ninguém assumir antes.
- Antes de cada envio final e antes de substituir um mundo não enviado, o app guarda uma cópia local (as 4 últimas, ajustável em Ajustes).

## Desenvolvimento

```
npm i
npm run dev
```

`npm test`, `npm run typecheck` e `npm run build` verificam o projeto. `npm run dist` gera o instalador local.

### Login do GitHub (uma vez, pelo dono do app)

Registre um OAuth App em GitHub > Settings > Developer settings > OAuth Apps, marque **Enable Device Flow** e ponha o Client ID em `src/main/github/oauth-app.ts`. O Client ID não é segredo.
