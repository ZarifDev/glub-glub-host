# MineServer

Servidor de Minecraft Java compartilhado entre amigos pela rede Radmin VPN. Não há host fixo: quem clica em Jogar hospeda, se ninguém estiver hospedando.

## Instalar

Baixe o `MineServer-Setup` na aba Releases e execute. A instalação não pergunta nada. É preciso ter o [Radmin VPN](https://www.radmin-vpn.com/) instalado.

## Entrar com GitHub

Cada jogador entra com a própria conta GitHub (código exibido no app, confirmado em github.com/login/device). O app se atualiza sozinho pelas Releases.

## Criar grupo

Escolha um repositório novo ou um privado existente (o mundo fica sempre privado), informe nome e senha da rede Radmin e a versão do Minecraft.

## Entrar no grupo

Entre na rede Radmin com o nome e a senha do grupo. Os grupos da rede aparecem no app; peça para entrar e o dono aceita. Se o grupo não aparecer, use o código de convite.

## Como funciona a trava

Um arquivo de trava no repositório indica quem hospeda e o IP Radmin dele, renovado a cada poucos segundos. Quem clica em Jogar com a trava livre ou vencida baixa o mundo, assume a trava e inicia o servidor. Quem encontra a trava ativa vê o IP do host e conecta nele. Ao parar, o host envia o mundo e libera a trava.

## Desenvolvimento

```
npm i
npm run dev
```

`npm test`, `npm run typecheck` e `npm run build` verificam o projeto. `npm run dist` gera o instalador local.
