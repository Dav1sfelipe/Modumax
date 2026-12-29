# Modumax

E-commerce de móveis com loja, conta do cliente, pedido pelo site com pagamento pessoal na entrega e painel administrativo.

- **Frontend:** HTML5, CSS3 e JavaScript puro (módulos ES, sem etapa de build)
- **Backend:** Node.js, Express e API REST
- **Banco:** PostgreSQL, com migrações em SQL
- **Pagamento:** pessoalmente, na entrega. O site não cobra nem pede dados de cartão

## 1. Pré-requisitos

- Node.js 20 ou superior
- PostgreSQL 15 ou superior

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
| `SMTP_*`, `MAIL_FROM` | E-mails de pedido confirmado e de recuperação de senha |

Sem SMTP, em desenvolvimento, o link de recuperação aparece no terminal do servidor. Com `NODE_ENV=production`, o servidor se recusa a iniciar se `APP_URL` não for `https://`. Sem SMTP ele inicia e registra um aviso, e os e-mails não são enviados. No Render, `APP_URL` pode ficar vazio, porque o endereço `.onrender.com` é usado automaticamente.

## 5. Pagamento na entrega

O cliente confirma o pedido no site e paga pessoalmente quando recebe os móveis. Não há nada para configurar. No painel, a equipe abre o pedido e clica em **Registrar pagamento** depois de receber. Um registro feito por engano pode ser desfeito.

## 6. Configurar o e-mail

Preencha `SMTP_HOST`, `SMTP_PORT`, `SMTP_USER`, `SMTP_PASS` e `MAIL_FROM` com os dados do seu provedor e reinicie o servidor. A loja envia a confirmação do pedido e o link de recuperação de senha.

## 7. Testar um pedido

1. Crie uma conta na loja e adicione um produto. O cupom `TESTE10` dá 10% em compras acima de R$ 500.
2. Preencha os dados e o endereço. O CEP completa a rua sozinho.
3. Confirme o pedido. O estoque baixa na hora.
4. No painel, abra **Pedidos**, atualize a entrega e registre o pagamento.

Testes automatizados, que usam um banco temporário:

```powershell
npm test
```

## 8. Painel administrativo

Entre em `/admin` com o `ADMIN_EMAIL` e o `ADMIN_PASSWORD` do `.env`. Troque a senha em **Configurações** no primeiro acesso.

| Perfil | Pode |
|---|---|
| Consulta | Ver tudo, sem alterar |
| Gerente | Operar pedidos, entregas, pagamentos recebidos, produtos, estoque, promoções, banners e cupons |
| Proprietário | Tudo, mais dados da loja, frete e equipe |

Esqueceu a senha? Altere `ADMIN_PASSWORD` no `.env` e rode `npm run admin:create`.

## 9. Como funciona um pedido

1. Ao confirmar, o servidor recalcula preço, cupom, frete e estoque. O valor do navegador nunca é usado; se algo mudou, o cliente revisa antes.
2. O pedido nasce `confirmed`, o estoque baixa e o carrinho é esvaziado, tudo em uma única transação. Clique duplo gera um pedido só.
3. A equipe avança a entrega (preparação, enviado, em transporte, entregue) e registra o pagamento quando recebe.
4. O cliente pode cancelar sozinho enquanto o preparo não começou. Depois disso, só a equipe cancela. O estoque volta automaticamente, uma única vez.

O painel separa o que já foi **Recebido** do que está **A receber na entrega**.

## 10. Estrutura

```
backend/
  server.js            inicialização e limpeza periódica
  src/config           ambiente, conexão e migrações
  src/routes           rotas da API
  src/controllers      entrada e saída HTTP
  src/services         regras: carrinho, pedidos, frete, sessões
  src/models           consultas do catálogo
  src/integrations     CEP e e-mail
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
- [ ] SMTP configurado
- [ ] Arquivar ou excluir os produtos marcados como "dado de teste" e cadastrar os reais
- [ ] Desativar o cupom `TESTE10` e revisar promoções e banners
- [ ] Preencher CNPJ, telefone, WhatsApp, e-mail, endereço e redes em **Configurações** e desligar o aviso de demonstração
- [ ] Revisar a tabela de frete. Os valores iniciais são exemplos
- [ ] Submeter a política de privacidade e os termos de uso a um advogado. Os textos são modelos iniciais, e o site não mostra esse aviso aos clientes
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
   - `SMTP_*`: podem ficar vazios agora e ser preenchidos depois.
4. Clique em **Apply**. A primeira publicação leva alguns minutos. Em **Logs**, a linha `server.started` indica que o site está no ar.
5. Abra o endereço `https://modumax-xxxx.onrender.com` mostrado no topo da página do serviço. O painel fica em `/admin`.

Na primeira inicialização, `npm run start:prod` cria as tabelas, grava as configurações e o frete iniciais, o catálogo de demonstração (`SEED_DEMO_DATA=true`) e o administrador. Nas seguintes, aplica só as migrations novas: produtos que você apagar não voltam, e uma senha trocada no painel não é redefinida.

### Depois de publicado

- **Atualizações:** cada `git push` no branch `main` publica uma nova versão automaticamente.
- **E-mail:** preencha `SMTP_HOST`, `SMTP_USER`, `SMTP_PASS` e ajuste `MAIL_FROM`.
- **Domínio próprio:** em **Settings > Custom Domains**, adicione o domínio e siga as instruções de DNS. Depois crie `APP_URL=https://seudominio.com.br` em **Environment**.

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

Para voltar depois, abra **Code > Codespaces** e escolha o Codespace existente: os dados continuam lá. Se a loja não estiver ligada, rode `npm start` no terminal.

O GitHub dá uma cota mensal gratuita de uso do Codespaces para contas pessoais. Pare o Codespace quando terminar (**Code > Codespaces > ... > Stop codespace**) para não gastar a cota à toa.

## 14. Vitrine no GitHub Pages

O GitHub Pages só publica arquivos estáticos, sem Node.js nem banco. Por isso a loja completa não roda nele. O workflow [`pages.yml`](.github/workflows/pages.yml) publica uma **vitrine**: a cada push no `main`, liga a loja num banco temporário, salva o catálogo em arquivos JSON e publica tudo em `https://<usuário>.github.io/<repositório>/`.

- **Funciona:** layout completo, página inicial, banners, busca, filtros, ordenação, páginas de produto e páginas institucionais.
- **Não funciona:** carrinho, cadastro, login, checkout e contato. Ao tentar, a vitrine avisa que isso exige a loja completa (Codespaces, seção 13, ou Render, seção 12).
- Os produtos mostrados são os de demonstração do seed.

Para ativar, uma única vez: no repositório, abra **Settings > Pages** e, em **Build and deployment > Source**, escolha **GitHub Actions**. Depois rode **Actions > Pages > Run workflow** (ou faça um push).

Para testar localmente com a loja ligada: `node backend/scripts/build-pages.js --api http://localhost:3000 --out _site` (sem `--base`, os caminhos ficam na raiz).
