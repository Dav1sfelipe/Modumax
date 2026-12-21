# Modumax

E-commerce de móveis com loja, conta do cliente, checkout pelo Mercado Pago e painel administrativo.

- **Frontend:** HTML5, CSS3 e JavaScript puro (módulos ES, sem etapa de build)
- **Backend:** Node.js, Express e API REST
- **Banco:** PostgreSQL, com migrações em SQL
- **Pagamentos:** Mercado Pago (cartão, Pix e boleto) com webhooks assinados

## 1. Pré-requisitos

- Node.js 20 ou superior
- PostgreSQL 15 ou superior
- Uma conta no [Mercado Pago Developers](https://www.mercadopago.com.br/developers) para aceitar pagamentos

## 2. Instalar e rodar (desenvolvimento)

```powershell
npm install
```

```powershell
npm run setup
```

```powershell
npm start
```

A loja abre em <http://localhost:3000> e o painel em <http://localhost:3000/admin>. O Express serve o frontend e a API no mesmo endereço, então não há um segundo servidor para iniciar.

O `setup` cria o `.env` com senhas aleatórias, inicia um PostgreSQL privado do projeto na porta 5433 (pasta `.localdb/`, sem tocar no serviço PostgreSQL da máquina), cria o banco, aplica as migrações, carrega os dados de teste e cria o administrador. Rodar de novo não apaga nada.

**Depois de reiniciar o computador**, ligue o banco local antes da loja:

```powershell
npm run db:local
```

Para desligá-lo: `npm run db:local:stop`. Para o servidor reiniciar sozinho a cada mudança no backend, use `npm run dev`.

## 3. Usar o seu próprio PostgreSQL

1. Copie `.env.example` para `.env`.
2. Preencha `DATABASE_URL=postgres://USUARIO:SENHA@localhost:5432/modumax`. Caracteres especiais na senha precisam ser codificados (`@` vira `%40`).
3. Defina `ADMIN_EMAIL` e `ADMIN_PASSWORD` (mínimo de 10 caracteres, com letras e números).
4. Rode, nesta ordem:

| Comando | O que faz |
|---|---|
| `npm run db:create` | Cria o banco de `DATABASE_URL`, se não existir |
| `npm run db:migrate` | Aplica as migrações pendentes de `backend/migrations/` |
| `npm run db:seed` | Carrega categorias, frete e produtos de teste (opcional, mas o frete e as categorias iniciais vêm daqui) |
| `npm run admin:create` | Cria o proprietário ou redefine a senha dele com o valor do `.env` |

`database/schema.sql` é um retrato do banco completo, só para consulta. Ele é gerado por `npm run db:schema`.

## 4. Variáveis de ambiente

Todas ficam no `.env` da raiz, que o Git ignora. O `.env.example` explica cada uma.

| Variável | Uso |
|---|---|
| `NODE_ENV`, `PORT`, `APP_URL` | Ambiente, porta e endereço público da loja |
| `CORS_ORIGINS`, `TRUST_PROXY` | Origens extras e número de proxies à frente do Node |
| `DATABASE_URL`, `DATABASE_SSL` | Conexão com o PostgreSQL |
| `ADMIN_NAME`, `ADMIN_EMAIL`, `ADMIN_PASSWORD` | Primeiro administrador |
| `MP_PUBLIC_KEY`, `MP_ACCESS_TOKEN` | Credenciais do Mercado Pago |
| `MP_WEBHOOK_SECRET` | Assinatura secreta dos webhooks |
| `MP_DEVICE_ID` | Libera o antifraude por dispositivo (seção 5) |
| `SMTP_*`, `MAIL_FROM` | Envio do e-mail de recuperação de senha |

Sem SMTP, em desenvolvimento, o link de recuperação aparece no terminal do servidor. Com `NODE_ENV=production`, o servidor se recusa a iniciar se faltar Mercado Pago, SMTP ou se `APP_URL` não for `https://`.

## 5. Configurar o Mercado Pago

1. Em [Suas integrações](https://www.mercadopago.com.br/developers/panel/app), crie uma aplicação para pagamentos online com Checkout Transparente (Bricks).
2. Abra **Credenciais de teste** e copie para o `.env`:
   - **Public Key** em `MP_PUBLIC_KEY`
   - **Access Token** em `MP_ACCESS_TOKEN`
3. Reinicie o servidor.

Enquanto esses campos estiverem vazios, a loja registra o pedido e avisa que o pagamento online não está disponível. Ela nunca simula uma aprovação.

Para vender de verdade, troque pelas **credenciais de produção**. Nenhuma linha de código muda.

**Antifraude por dispositivo.** O SDK do Mercado Pago injeta um script embutido que a política de segurança da loja (CSP) bloqueia. `MP_DEVICE_ID=true` libera esse script somente na página `/checkout`. Isso pode melhorar a aprovação de cartões, mas reduz a proteção contra injeção de scripts nessa página.

## 6. Configurar os webhooks

O Mercado Pago precisa alcançar a loja por um endereço público com HTTPS. Em desenvolvimento, use um túnel (ngrok, Cloudflare Tunnel) apontado para a porta 3000.

1. Na sua aplicação, abra **Webhooks > Configurar notificações**.
2. Informe a URL `https://SEU-DOMINIO/api/webhooks/mercadopago`.
3. Marque o evento **Pagamentos**.
4. Copie a **assinatura secreta** para `MP_WEBHOOK_SECRET` e reinicie o servidor.
5. Defina `APP_URL` com o mesmo domínio público.

Notificações sem assinatura válida são recusadas. O painel lista as recebidas em **Webhooks**. Se alguma se perder, uma rotina confere os pagamentos pendentes no Mercado Pago a cada 5 minutos, e o botão **Conferir no Mercado Pago** faz isso na hora em cada pedido.

## 7. Testar uma compra

1. Com as credenciais de teste no `.env`, crie uma conta na loja e adicione um produto. O cupom `TESTE10` dá 10% em compras acima de R$ 500.
2. No checkout, preencha os dados e o endereço. O CEP completa a rua sozinho.
3. Pague com um dos [cartões de teste](https://www.mercadopago.com.br/developers/pt/docs/checkout-pro/test-cards). O nome do titular define o resultado: `APRO` aprova, `OTHE` recusa, `CONT` deixa pendente. Use o CPF de teste `12345678909`.
4. Confira em **Pedidos** no painel. Só pagamentos aprovados aparecem em **Vendas confirmadas**. Os demais ficam em **Tentativas sem pagamento**.

Testes automatizados, que usam um banco temporário e um Mercado Pago falso isolado da loja:

```powershell
npm test
```

## 8. Painel administrativo

Entre em `/admin` com o `ADMIN_EMAIL` e o `ADMIN_PASSWORD` do `.env`. Troque a senha em **Configurações** no primeiro acesso.

| Perfil | Pode |
|---|---|
| Consulta | Ver tudo, sem alterar |
| Gerente | Operar pedidos, entregas, produtos, estoque, promoções, banners e cupons |
| Proprietário | Tudo, mais reembolsos, dados da loja, frete e equipe |

Esqueceu a senha? Altere `ADMIN_PASSWORD` no `.env` e rode `npm run admin:create`.

## 9. Como uma venda é confirmada

1. O checkout cria um pedido `open`, que é uma tentativa, e reserva o estoque por 30 minutos.
2. O cartão é digitado em campos do próprio Mercado Pago. A Modumax recebe apenas um token.
3. O servidor cria o pagamento com chave de idempotência e consulta o resultado no gateway.
4. O webhook tem a assinatura conferida e o pagamento é consultado de novo na API. O conteúdo da notificação nunca é usado como prova.
5. Valor, moeda e referência precisam bater com o pedido. Só então ele vira `confirmed`, o estoque baixa e a venda entra nos indicadores, tudo em uma única transação.

Notificações repetidas ou simultâneas não duplicam a venda nem a baixa de estoque. Casos que exigem decisão humana, como um pagamento aprovado após o cancelamento, aparecem em **Precisam de atenção**.

## 10. Estrutura

```
backend/
  server.js            inicialização e rotina de conferência
  src/config           ambiente, conexão e migrações
  src/routes           rotas da API
  src/controllers      entrada e saída HTTP
  src/services         regras: carrinho, pedidos, pagamentos, frete, sessões
  src/models           consultas do catálogo
  src/integrations     Mercado Pago, CEP e e-mail
  migrations/          SQL versionado
  scripts/             setup, seed, administrador e banco
  tests/               testes automatizados
frontend/
  index.html, pages/   páginas da loja
  admin/               painel
  css/, js/, assets/
database/schema.sql    retrato do banco
uploads/               imagens enviadas pelo painel
```

## 11. Antes de publicar

- [ ] `NODE_ENV=production`, `APP_URL` com `https://` e `TRUST_PROXY` conforme a hospedagem
- [ ] Credenciais de produção do Mercado Pago e webhook configurado
- [ ] SMTP configurado
- [ ] Arquivar ou excluir os produtos marcados como "dado de teste" e cadastrar os reais
- [ ] Desativar o cupom `TESTE10` e revisar promoções e banners
- [ ] Preencher CNPJ, telefone, WhatsApp, e-mail, endereço e redes em **Configurações** e desligar o aviso de demonstração
- [ ] Revisar a tabela de frete. Os valores iniciais são exemplos
- [ ] Submeter a política de privacidade e os termos de uso a um advogado. Os textos são modelos
- [ ] Backup do banco e da pasta `uploads/`

As fotos de demonstração são carregadas do Unsplash e precisam de internet. As licenças de fontes e ícones estão em `frontend/assets/LICENCAS.txt`.
