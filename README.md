# Glub Glub Host

Jogue o mesmo mundo de Minecraft Java com amigos, sem alugar servidor: quem estiver disponível abre o mundo no próprio PC.

**[Baixar para Windows](https://github.com/ZarifDev/glub-glub-host/releases/latest)**: pegue o arquivo que termina em `.exe`.

## Instalar

Você precisa de Windows 10 ou 11, Minecraft Java e uma conta no GitHub (gratuita).

1. Abra o arquivo baixado. Se o Windows avisar que o editor é desconhecido, clique em **Mais informações** e **Executar assim mesmo**.
2. No app, clique em **Entrar** e confirme no GitHub o código mostrado.
3. Se o app pedir o Radmin VPN, clique em **Baixar Radmin**. É ele que liga os PCs do grupo.

## Montar o grupo

**Se você vai criar:**

1. Clique em **Criar grupo**.
2. Copie o código de convite e mande aos amigos.
3. Aceite cada pedido.

**Se você foi convidado:**

1. Clique em **Entrar com código** e cole o código.
2. Espere o dono aceitar.

## Jogar

**Ninguém hospedando? Abra você:**

- **Abrir servidor:** você pode sair do jogo e os outros continuam.
- **Abrir LAN:** pesa menos no PC, mas se você sair todos caem.

**Alguém já hospedando?** Deixe o app aberto e, no Minecraft, vá em **Multijogador** e escolha **Nome do grupo (Glub Glub)**.

**Terminou de hospedar?** Clique em **Parar** e espere o envio do mundo antes de fechar o app.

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

[Arquitetura](CONTEXTO.md) · [Regras](REGRAS.md)
