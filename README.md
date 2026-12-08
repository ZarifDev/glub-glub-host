# MineServer

Servidor de Minecraft Java compartilhado entre amigos pela rede Radmin VPN. Não há host fixo: quem clica em Jogar hospeda, se ninguém estiver hospedando.

## Instalar

Baixe o `MineServer-Setup` na aba Releases e execute. A instalação não pergunta nada. É preciso ter o [Radmin VPN](https://www.radmin-vpn.com/) instalado.

## Criar grupo

1. Crie um repositório privado no GitHub. Ele guarda o mundo.
2. Crie um [token fine-grained](https://github.com/settings/personal-access-tokens/new) só para esse repositório, com Contents: leitura e escrita.
3. No app, escolha Criar grupo e preencha repositório, token, nome e senha da rede Radmin e versão do Minecraft.
4. Envie o código de convite para os amigos.

## Entrar no grupo

Entre na rede Radmin com o nome e a senha que o criador passou (Radmin não tem como entrar por linha de comando), depois cole o convite no app.

## Como funciona a trava

Um arquivo de trava no repositório indica quem hospeda e o IP Radmin dele, renovado a cada poucos segundos. Quem clica em Jogar com a trava livre ou vencida baixa o mundo, assume a trava e inicia o servidor. Quem encontra a trava ativa vê o IP do host e conecta nele. Ao parar, o host envia o mundo e libera a trava.

## Desenvolvimento

```
npm i
npm run dev
```

`npm test`, `npm run typecheck` e `npm run build` verificam o projeto. `npm run dist` gera o instalador local.
