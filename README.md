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
| `UPLOADS_DIR` | Pasta das fotos enviadas pelo painel (padrão: `uploads/`) |
| `SEED_DEMO_DATA` | Catálogo de demonstração na primeira inicialização em hospedagem (seção 12) |
| `DATABASE_URL`, `DATABASE_SSL` | Conexão com o PostgreSQL |
| `ADMIN_NAME`, `ADMIN_EMAIL`, `ADMIN_PASSWORD` | Primeiro administrador |
| `MP_PUBLIC_KEY`, `MP_ACCESS_TOKEN` | Credenciais do Mercado Pago |
| `MP_WEBHOOK_SECRET` | Assinatura secreta dos webhooks |
| `MP_DEVICE_ID` | Libera o antifraude por dispositivo (seção 5) |
| `SMTP_*`, `MAIL_FROM` | Envio do e-mail de recuperação de senha |

Sem SMTP, em desenvolvimento, o link de recuperação aparece no terminal do servidor. Com `NODE_ENV=production`, o servidor se recusa a iniciar se `APP_URL` não for `https://`. Sem Mercado Pago ou SMTP ele inicia e registra um aviso: o checkout informa que o pagamento está indisponível (nada é simulado) e os e-mails não são enviados. No Render, `APP_URL` pode ficar vazio, porque o endereço `.onrender.com` é usado automaticamente.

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
- [ ] Backup do banco e da pasta `uploads/` (ou do disco apontado por `UPLOADS_DIR`)

As imagens de demonstração são ilustrações próprias, em `frontend/assets/images/ilustracoes`, geradas por `npm run illustrations`. Para usar fotos reais, envie-as em **Produtos** e **Banners** no painel.

Os nomes e os preços estão ocultos nas páginas de produtos. Para voltar a mostrá-los, mude `SHOW_NAMES` e `SHOW_PRICES` para `true` em `frontend/js/display.js`. Carrinho, checkout e pedidos sempre mostram o item e o valor. As licenças de fontes e ícones estão em `frontend/assets/LICENCAS.txt`.

## 12. Publicar no Render

O GitHub guarda o código, mas não executa Node.js nem PostgreSQL (o GitHub Pages só publica páginas estáticas). O arquivo [`render.yaml`](render.yaml) descreve a hospedagem no [Render](https://render.com): o site, o banco e a ligação entre eles.

### Primeira publicação

1. Crie uma conta no Render entrando com o GitHub e autorize o acesso ao repositório `Modumax`.
2. No painel, clique em **New > Blueprint** e escolha o repositório. O Render lê o `render.yaml` e mostra o site `modumax` e o banco `modumax-db`.
3. Preencha os valores pedidos:
   - `ADMIN_EMAIL`: o e-mail que você usará no `/admin`;
   - `ADMIN_PASSWORD`: uma senha nova, com pelo menos 10 caracteres (não reaproveite a do `.env` local);
   - `MP_*` e `SMTP_*`: podem ficar vazios agora e ser preenchidos depois.
4. Clique em **Apply**. A primeira publicação leva alguns minutos. Em **Logs**, a linha `server.started` indica que o site está no ar.
5. Abra o endereço `https://modumax-xxxx.onrender.com` mostrado no topo da página do serviço. O painel fica em `/admin`.

Na primeira inicialização, `npm run start:prod` cria as tabelas, grava as configurações e o frete iniciais, o catálogo de demonstração (`SEED_DEMO_DATA=true`) e o administrador. Nas seguintes, aplica só as migrations novas: produtos que você apagar não voltam, e uma senha trocada no painel não é redefinida.

### Depois de publicado

- **Atualizações:** cada `git push` no branch `main` publica uma nova versão automaticamente.
- **Mercado Pago:** em **Environment**, preencha `MP_PUBLIC_KEY`, `MP_ACCESS_TOKEN` e `MP_WEBHOOK_SECRET` e salve. O Render reinicia o site. Cadastre o webhook (seção 6) com `https://SEU-ENDERECO/api/webhooks/mercadopago`.
- **E-mail:** preencha `SMTP_HOST`, `SMTP_USER`, `SMTP_PASS` e ajuste `MAIL_FROM`.
- **Domínio próprio:** em **Settings > Custom Domains**, adicione o domínio e siga as instruções de DNS. Depois crie `APP_URL=https://seudominio.com.br` em **Environment** e troque a URL do webhook no Mercado Pago.

### Limites do plano gratuito

O `render.yaml` usa os planos gratuitos para você testar sem custo. Para vender de verdade, mude para planos pagos no painel ou no próprio arquivo:

- o site gratuito "dorme" após 15 minutos sem visitas, e a próxima visita demora para abrir;
- o banco gratuito expira 30 dias após a criação e é apagado se não for promovido a um plano pago;
- não há disco permanente: as fotos enviadas pelo painel somem a cada nova publicação. Em um plano pago, descomente o bloco `disk` no `render.yaml` e crie `UPLOADS_DIR=/var/data/uploads`.

Preços e limites mudam com frequência. Confira em [render.com/pricing](https://render.com/pricing) antes de escolher.

## 13. Ver a loja completa pelo GitHub (Codespaces)

O GitHub Codespaces cria um computador temporário na nuvem, com Node.js e PostgreSQL, e abre a loja no seu navegador. Serve para ver e testar o site inteiro (loja, carrinho, conta e painel) sem instalar nada. Não é uma hospedagem: o endereço é privado, ligado à sua conta do GitHub, e a máquina desliga após um período sem uso. Para clientes, publique no Render (seção 12).

1. No repositório, clique em **Code > Codespaces > Create codespace on main**.
2. Aguarde alguns minutos na primeira vez. A pasta [`.devcontainer`](.devcontainer) instala as dependências, cria o banco e grava os produtos de demonstração.
3. A loja liga sozinha no terminal. Abra a aba **PORTS** e clique no ícone de globo da porta **3000 (Loja Modumax)**.
4. O painel fica no mesmo endereço com `/admin` no final. Para ver o e-mail e a senha do administrador, rode no terminal do Codespace: `grep '^ADMIN_' .env`.

Para voltar depois, abra **Code > Codespaces** e escolha o Codespace existente: os dados continuam lá. Se a loja não estiver ligada, rode `npm start` no terminal. Sem chaves do Mercado Pago, o checkout mostra que o pagamento está indisponível.

O GitHub dá uma cota mensal gratuita de uso do Codespaces para contas pessoais. Pare o Codespace quando terminar (**Code > Codespaces > ... > Stop codespace**) para não gastar a cota à toa.

## 14. Vitrine no GitHub Pages

O GitHub Pages só publica arquivos estáticos, sem Node.js nem banco. Por isso a loja completa não roda nele. O workflow [`pages.yml`](.github/workflows/pages.yml) publica uma **vitrine**: a cada push no `main`, liga a loja num banco temporário, salva o catálogo em arquivos JSON e publica tudo em `https://<usuário>.github.io/<repositório>/`.

- **Funciona:** layout completo, página inicial, banners, busca, filtros, ordenação, páginas de produto e páginas institucionais.
- **Não funciona:** carrinho, cadastro, login, checkout e contato. Ao tentar, a vitrine avisa que isso exige a loja completa (Codespaces, seção 13, ou Render, seção 12).
- Os produtos mostrados são os de demonstração do seed.

Para ativar, uma única vez: no repositório, abra **Settings > Pages** e, em **Build and deployment > Source**, escolha **GitHub Actions**. Depois rode **Actions > Pages > Run workflow** (ou faça um push).

Para testar localmente com a loja ligada: `node backend/scripts/build-pages.js --api http://localhost:3000 --out _site` (sem `--base`, os caminhos ficam na raiz).
