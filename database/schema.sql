-- GERADO por "npm run db:schema". Não edite: altere criando uma nova migration em backend/migrations.
-- Alternativa ao "npm run db:migrate" para criar a estrutura via psql em um banco vazio.
BEGIN;
-- ═════ 001_initial_schema.sql ═════
-- Modumax — estrutura inicial.
-- Valores monetários são sempre inteiros em centavos (sem erro de ponto flutuante).

CREATE FUNCTION set_updated_at() RETURNS trigger LANGUAGE plpgsql AS $$
BEGIN NEW.updated_at := now(); RETURN NEW; END $$;

-- ───────────── Contas ─────────────
CREATE TABLE users (
  id                bigint GENERATED ALWAYS AS IDENTITY PRIMARY KEY,
  name              text NOT NULL,
  email             text NOT NULL,
  phone             text,
  cpf               char(11) CHECK (cpf ~ '^[0-9]{11}$'),
  password_hash     text NOT NULL,
  terms_accepted_at timestamptz NOT NULL,
  marketing_opt_in  boolean NOT NULL DEFAULT false,
  anonymized_at     timestamptz,             -- LGPD: conta eliminada a pedido do titular
  created_at        timestamptz NOT NULL DEFAULT now(),
  updated_at        timestamptz NOT NULL DEFAULT now()
);
CREATE UNIQUE INDEX users_email_key ON users (lower(email));
CREATE INDEX users_created_idx ON users (created_at DESC);

CREATE TABLE admin_users (
  id            bigint GENERATED ALWAYS AS IDENTITY PRIMARY KEY,
  name          text NOT NULL,
  email         text NOT NULL,
  password_hash text NOT NULL,
  role          text NOT NULL DEFAULT 'viewer' CHECK (role IN ('owner','manager','viewer')),
  active        boolean NOT NULL DEFAULT true,
  last_login_at timestamptz,
  created_at    timestamptz NOT NULL DEFAULT now(),
  updated_at    timestamptz NOT NULL DEFAULT now()
);
CREATE UNIQUE INDEX admin_users_email_key ON admin_users (lower(email));

-- Sessões opacas: o cookie leva o token; o banco guarda apenas o SHA-256 dele.
CREATE TABLE sessions (
  token_hash char(64) PRIMARY KEY,
  user_id    bigint REFERENCES users(id) ON DELETE CASCADE,
  admin_id   bigint REFERENCES admin_users(id) ON DELETE CASCADE,
  expires_at timestamptz NOT NULL,
  created_at timestamptz NOT NULL DEFAULT now(),
  CHECK (num_nonnulls(user_id, admin_id) = 1)
);
CREATE INDEX sessions_user_idx ON sessions (user_id);
CREATE INDEX sessions_admin_idx ON sessions (admin_id);
CREATE INDEX sessions_expires_idx ON sessions (expires_at);

CREATE TABLE password_reset_tokens (
  token_hash char(64) PRIMARY KEY,
  user_id    bigint NOT NULL REFERENCES users(id) ON DELETE CASCADE,
  expires_at timestamptz NOT NULL,
  used_at    timestamptz,
  created_at timestamptz NOT NULL DEFAULT now()
);
CREATE INDEX password_reset_user_idx ON password_reset_tokens (user_id);

CREATE TABLE addresses (
  id           bigint GENERATED ALWAYS AS IDENTITY PRIMARY KEY,
  user_id      bigint NOT NULL REFERENCES users(id) ON DELETE CASCADE,
  label        text NOT NULL DEFAULT 'Casa',
  cep          char(8) NOT NULL CHECK (cep ~ '^[0-9]{8}$'),
  street       text NOT NULL,
  number       text NOT NULL,
  complement   text,
  district     text NOT NULL,
  city         text NOT NULL,
  state        char(2) NOT NULL,
  is_default   boolean NOT NULL DEFAULT false,
  created_at   timestamptz NOT NULL DEFAULT now(),
  updated_at   timestamptz NOT NULL DEFAULT now()
);
CREATE INDEX addresses_user_idx ON addresses (user_id);
CREATE UNIQUE INDEX addresses_one_default ON addresses (user_id) WHERE is_default;

-- ───────────── Catálogo ─────────────
CREATE TABLE categories (
  id         bigint GENERATED ALWAYS AS IDENTITY PRIMARY KEY,
  name       text NOT NULL,
  slug       text NOT NULL UNIQUE,
  icon       text NOT NULL DEFAULT 'cat-decoracao',
  sort_order int NOT NULL DEFAULT 0,
  active     boolean NOT NULL DEFAULT true,
  created_at timestamptz NOT NULL DEFAULT now(),
  updated_at timestamptz NOT NULL DEFAULT now()
);

CREATE TABLE products (
  id                  bigint GENERATED ALWAYS AS IDENTITY PRIMARY KEY,
  sku                 text NOT NULL UNIQUE,
  slug                text NOT NULL UNIQUE,
  name                text NOT NULL,
  short_description   text NOT NULL DEFAULT '',
  description         text NOT NULL DEFAULT '',
  category_id         bigint NOT NULL REFERENCES categories(id) ON DELETE RESTRICT,
  price_cents         int NOT NULL CHECK (price_cents > 0),
  stock               int NOT NULL DEFAULT 0 CHECK (stock >= 0),   -- usado quando não há variações
  low_stock_threshold int NOT NULL DEFAULT 3 CHECK (low_stock_threshold >= 0),
  width_cm            numeric(7,1) CHECK (width_cm > 0),
  height_cm           numeric(7,1) CHECK (height_cm > 0),
  depth_cm            numeric(7,1) CHECK (depth_cm > 0),
  weight_kg           numeric(7,2) NOT NULL DEFAULT 10 CHECK (weight_kg > 0),
  material            text NOT NULL DEFAULT '',
  status              text NOT NULL DEFAULT 'active' CHECK (status IN ('active','inactive','archived')),
  is_demo             boolean NOT NULL DEFAULT false,              -- dado fictício de demonstração
  created_at          timestamptz NOT NULL DEFAULT now(),
  updated_at          timestamptz NOT NULL DEFAULT now()
);
CREATE INDEX products_category_idx ON products (category_id);
CREATE INDEX products_status_created_idx ON products (status, created_at DESC);

CREATE TABLE product_images (
  id         bigint GENERATED ALWAYS AS IDENTITY PRIMARY KEY,
  product_id bigint NOT NULL REFERENCES products(id) ON DELETE CASCADE,
  url        text NOT NULL,
  alt        text NOT NULL DEFAULT '',
  sort_order int NOT NULL DEFAULT 0          -- a menor posição é a imagem principal
);
CREATE INDEX product_images_product_idx ON product_images (product_id, sort_order);

CREATE TABLE product_variants (
  id                bigint GENERATED ALWAYS AS IDENTITY PRIMARY KEY,
  product_id        bigint NOT NULL REFERENCES products(id) ON DELETE CASCADE,
  name              text NOT NULL,
  color_hex         char(7) CHECK (color_hex ~ '^#[0-9A-Fa-f]{6}$'),
  price_delta_cents int NOT NULL DEFAULT 0 CHECK (price_delta_cents >= 0),
  stock             int NOT NULL DEFAULT 0 CHECK (stock >= 0),
  active            boolean NOT NULL DEFAULT true,
  sort_order        int NOT NULL DEFAULT 0,
  UNIQUE (product_id, name)
);

CREATE TABLE promotions (
  id             bigint GENERATED ALWAYS AS IDENTITY PRIMARY KEY,
  name           text NOT NULL,
  product_id     bigint REFERENCES products(id) ON DELETE CASCADE,
  category_id    bigint REFERENCES categories(id) ON DELETE CASCADE,
  discount_type  text NOT NULL CHECK (discount_type IN ('percent','fixed_price')),
  discount_value int NOT NULL CHECK (discount_value > 0),   -- percentual ou preço final em centavos
  starts_at      timestamptz NOT NULL DEFAULT now(),
  ends_at        timestamptz,
  active         boolean NOT NULL DEFAULT true,
  created_at     timestamptz NOT NULL DEFAULT now(),
  updated_at     timestamptz NOT NULL DEFAULT now(),
  CHECK (num_nonnulls(product_id, category_id) = 1),
  CHECK (discount_type <> 'percent' OR discount_value < 100),
  CHECK (discount_type <> 'fixed_price' OR product_id IS NOT NULL),
  CHECK (ends_at IS NULL OR ends_at > starts_at)
);
CREATE INDEX promotions_product_idx ON promotions (product_id) WHERE active;
CREATE INDEX promotions_category_idx ON promotions (category_id) WHERE active;

CREATE TABLE banners (
  id           bigint GENERATED ALWAYS AS IDENTITY PRIMARY KEY,
  image_url    text NOT NULL,
  title        text NOT NULL,
  subtitle     text NOT NULL DEFAULT '',
  promo_text   text NOT NULL DEFAULT '',
  button_label text NOT NULL DEFAULT '',
  link_url     text NOT NULL DEFAULT '/produtos',
  sort_order   int NOT NULL DEFAULT 0,
  active       boolean NOT NULL DEFAULT true,
  starts_at    timestamptz,
  ends_at      timestamptz,
  created_at   timestamptz NOT NULL DEFAULT now(),
  updated_at   timestamptz NOT NULL DEFAULT now(),
  CHECK (ends_at IS NULL OR starts_at IS NULL OR ends_at > starts_at)
);

CREATE TABLE coupons (
  id                 bigint GENERATED ALWAYS AS IDENTITY PRIMARY KEY,
  code               text NOT NULL UNIQUE CHECK (code = upper(code)),
  discount_type      text NOT NULL CHECK (discount_type IN ('percent','fixed')),
  discount_value     int NOT NULL CHECK (discount_value > 0),
  min_subtotal_cents int NOT NULL DEFAULT 0 CHECK (min_subtotal_cents >= 0),
  max_uses           int CHECK (max_uses > 0),
  starts_at          timestamptz,
  ends_at            timestamptz,
  active             boolean NOT NULL DEFAULT true,
  created_at         timestamptz NOT NULL DEFAULT now(),
  updated_at         timestamptz NOT NULL DEFAULT now(),
  CHECK (discount_type <> 'percent' OR discount_value <= 90)
);

-- ───────────── Carrinho ─────────────
CREATE TABLE carts (
  id         bigint GENERATED ALWAYS AS IDENTITY PRIMARY KEY,
  user_id    bigint UNIQUE REFERENCES users(id) ON DELETE CASCADE,
  token_hash char(64) UNIQUE,                -- carrinho de visitante
  coupon_id  bigint REFERENCES coupons(id) ON DELETE SET NULL,
  created_at timestamptz NOT NULL DEFAULT now(),
  updated_at timestamptz NOT NULL DEFAULT now(),
  CHECK (num_nonnulls(user_id, token_hash) = 1)
);

CREATE TABLE cart_items (
  id         bigint GENERATED ALWAYS AS IDENTITY PRIMARY KEY,
  cart_id    bigint NOT NULL REFERENCES carts(id) ON DELETE CASCADE,
  product_id bigint NOT NULL REFERENCES products(id) ON DELETE CASCADE,
  variant_id bigint REFERENCES product_variants(id) ON DELETE CASCADE,
  quantity   int NOT NULL CHECK (quantity BETWEEN 1 AND 99),
  created_at timestamptz NOT NULL DEFAULT now(),
  UNIQUE NULLS NOT DISTINCT (cart_id, product_id, variant_id)
);

-- ───────────── Pedidos ─────────────
-- status separa TENTATIVA ('open') de VENDA ('confirmed'); só o gateway leva a 'confirmed'.
CREATE TABLE orders (
  id                 bigint GENERATED ALWAYS AS IDENTITY (START WITH 1001) PRIMARY KEY,
  public_id          uuid NOT NULL UNIQUE DEFAULT gen_random_uuid(),   -- external_reference no gateway
  user_id            bigint NOT NULL REFERENCES users(id) ON DELETE RESTRICT,
  checkout_key       uuid NOT NULL,          -- idempotência do checkout
  status             text NOT NULL DEFAULT 'open'
                     CHECK (status IN ('open','confirmed','cancelled','refunded')),
  payment_status     text NOT NULL DEFAULT 'pending'
                     CHECK (payment_status IN ('pending','awaiting_payment','approved','rejected','cancelled','refunded')),
  fulfillment_status text NOT NULL DEFAULT 'awaiting_processing'
                     CHECK (fulfillment_status IN ('awaiting_processing','preparing','shipped','in_transit','delivered','cancelled')),
  payment_method     text,
  customer_name      text NOT NULL,
  customer_email     text NOT NULL,
  customer_phone     text NOT NULL,
  customer_cpf       char(11) NOT NULL,
  ship_cep           char(8) NOT NULL,
  ship_street        text NOT NULL,
  ship_number        text NOT NULL,
  ship_complement    text,
  ship_district      text NOT NULL,
  ship_city          text NOT NULL,
  ship_state         char(2) NOT NULL,
  shipping_service   text NOT NULL,
  shipping_days      int NOT NULL,
  subtotal_cents     int NOT NULL CHECK (subtotal_cents > 0),
  discount_cents     int NOT NULL DEFAULT 0 CHECK (discount_cents >= 0),
  shipping_cents     int NOT NULL CHECK (shipping_cents >= 0),
  total_cents        int NOT NULL CHECK (total_cents > 0),
  coupon_id          bigint REFERENCES coupons(id) ON DELETE SET NULL,
  coupon_code        text,
  tracking_code      text,
  reserved_until     timestamptz,            -- reserva temporária de estoque durante o pagamento
  needs_attention    text,                   -- divergência que exige ação do lojista
  paid_at            timestamptz,            -- data da confirmação pelo gateway
  created_at         timestamptz NOT NULL DEFAULT now(),
  updated_at         timestamptz NOT NULL DEFAULT now(),
  UNIQUE (user_id, checkout_key),
  CHECK (total_cents = subtotal_cents - discount_cents + shipping_cents),
  CHECK (status NOT IN ('confirmed','refunded') OR paid_at IS NOT NULL),
  CHECK (payment_status <> 'approved' OR status = 'confirmed')
);
CREATE INDEX orders_user_idx ON orders (user_id, created_at DESC);
CREATE INDEX orders_created_idx ON orders (created_at DESC);
CREATE INDEX orders_payment_status_idx ON orders (payment_status, created_at DESC);
CREATE INDEX orders_paid_idx ON orders (paid_at) WHERE paid_at IS NOT NULL;
CREATE INDEX orders_email_idx ON orders (lower(customer_email));
CREATE INDEX orders_reserved_idx ON orders (reserved_until) WHERE status = 'open';

CREATE TABLE order_items (
  id                   bigint GENERATED ALWAYS AS IDENTITY PRIMARY KEY,
  order_id             bigint NOT NULL REFERENCES orders(id) ON DELETE CASCADE,
  product_id           bigint REFERENCES products(id) ON DELETE SET NULL,
  variant_id           bigint REFERENCES product_variants(id) ON DELETE SET NULL,
  product_name         text NOT NULL,        -- fotografia do momento da compra
  variant_name         text,
  sku                  text NOT NULL,
  image_url            text,
  quantity             int NOT NULL CHECK (quantity > 0),
  unit_price_cents     int NOT NULL CHECK (unit_price_cents > 0),
  original_price_cents int NOT NULL
);
CREATE INDEX order_items_order_idx ON order_items (order_id);
CREATE INDEX order_items_product_idx ON order_items (product_id);

CREATE TABLE order_status_history (
  id         bigint GENERATED ALWAYS AS IDENTITY PRIMARY KEY,
  order_id   bigint NOT NULL REFERENCES orders(id) ON DELETE CASCADE,
  kind       text NOT NULL CHECK (kind IN ('order','payment','fulfillment')),
  from_value text,
  to_value   text NOT NULL,
  source     text NOT NULL,                  -- customer | gateway | admin | system
  admin_id   bigint REFERENCES admin_users(id) ON DELETE SET NULL,
  note       text,
  created_at timestamptz NOT NULL DEFAULT clock_timestamp()
);
CREATE INDEX order_history_order_idx ON order_status_history (order_id, created_at);

-- Uma linha por tentativa de pagamento. Nunca guarda número, CVV ou token de cartão.
CREATE TABLE payments (
  id                 bigint GENERATED ALWAYS AS IDENTITY PRIMARY KEY,
  order_id           bigint NOT NULL REFERENCES orders(id) ON DELETE RESTRICT,
  attempt_key        uuid NOT NULL UNIQUE DEFAULT gen_random_uuid(),   -- X-Idempotency-Key
  gateway            text NOT NULL DEFAULT 'mercadopago',
  gateway_payment_id text,
  status             text NOT NULL DEFAULT 'pending'
                     CHECK (status IN ('pending','awaiting_payment','approved','rejected','cancelled','refunded')),
  gateway_status     text,
  status_detail      text,
  method             text,                   -- pix, visa, bolbradesco...
  method_type        text,                   -- credit_card, bank_transfer, ticket...
  installments       int,
  amount_cents       int NOT NULL CHECK (amount_cents > 0),
  refunded_cents     int NOT NULL DEFAULT 0,
  pix_qr_code        text,
  pix_qr_base64      text,
  ticket_url         text,
  expires_at         timestamptz,
  gateway_updated_at timestamptz,
  approved_at        timestamptz,
  created_at         timestamptz NOT NULL DEFAULT now(),
  updated_at         timestamptz NOT NULL DEFAULT now(),
  UNIQUE (gateway, gateway_payment_id)
);
CREATE INDEX payments_order_idx ON payments (order_id, created_at DESC);

CREATE TABLE webhook_events (
  id           bigint GENERATED ALWAYS AS IDENTITY PRIMARY KEY,
  gateway      text NOT NULL DEFAULT 'mercadopago',
  event_key    text NOT NULL,
  topic        text NOT NULL,
  resource_id  text NOT NULL,
  payload      jsonb NOT NULL,
  status       text NOT NULL DEFAULT 'received' CHECK (status IN ('received','processed','ignored','failed')),
  attempts     int NOT NULL DEFAULT 1,
  error        text,
  order_id     bigint REFERENCES orders(id) ON DELETE SET NULL,
  received_at  timestamptz NOT NULL DEFAULT now(),
  processed_at timestamptz,
  UNIQUE (gateway, event_key)
);
CREATE INDEX webhook_events_received_idx ON webhook_events (received_at DESC);

CREATE TABLE inventory_movements (
  id            bigint GENERATED ALWAYS AS IDENTITY PRIMARY KEY,
  product_id    bigint NOT NULL REFERENCES products(id) ON DELETE CASCADE,
  variant_id    bigint REFERENCES product_variants(id) ON DELETE SET NULL,
  order_item_id bigint REFERENCES order_items(id) ON DELETE SET NULL,
  type          text NOT NULL CHECK (type IN ('initial','sale','return','adjustment')),
  quantity      int NOT NULL,                -- negativo = saída
  stock_after   int NOT NULL,
  admin_id      bigint REFERENCES admin_users(id) ON DELETE SET NULL,
  note          text,
  created_at    timestamptz NOT NULL DEFAULT now()
);
CREATE INDEX inventory_product_idx ON inventory_movements (product_id, created_at DESC);
-- Garantia no banco: cada item vendido baixa (e devolve) estoque no máximo uma vez.
CREATE UNIQUE INDEX inventory_once_per_item ON inventory_movements (order_item_id, type)
  WHERE order_item_id IS NOT NULL;

-- ───────────── Operação da loja ─────────────
CREATE TABLE shipping_rates (
  state        char(2) PRIMARY KEY,
  base_cents   int NOT NULL CHECK (base_cents >= 0),
  per_kg_cents int NOT NULL DEFAULT 0 CHECK (per_kg_cents >= 0),
  days         int NOT NULL CHECK (days > 0),
  active       boolean NOT NULL DEFAULT true
);

CREATE TABLE store_settings (
  key        text PRIMARY KEY,
  value      text NOT NULL DEFAULT '',
  updated_at timestamptz NOT NULL DEFAULT now()
);

CREATE TABLE contact_messages (
  id         bigint GENERATED ALWAYS AS IDENTITY PRIMARY KEY,
  name       text NOT NULL,
  email      text NOT NULL,
  phone      text,
  subject    text NOT NULL,
  message    text NOT NULL,
  handled_at timestamptz,
  created_at timestamptz NOT NULL DEFAULT now()
);

CREATE TABLE audit_log (
  id         bigint GENERATED ALWAYS AS IDENTITY PRIMARY KEY,
  admin_id   bigint REFERENCES admin_users(id) ON DELETE SET NULL,
  action     text NOT NULL,
  entity     text NOT NULL,
  entity_id  text,
  details    jsonb NOT NULL DEFAULT '{}',
  created_at timestamptz NOT NULL DEFAULT now()
);
CREATE INDEX audit_created_idx ON audit_log (created_at DESC);

DO $$ DECLARE t text; BEGIN
  FOREACH t IN ARRAY ARRAY['users','admin_users','addresses','categories','products','promotions','banners','coupons','carts','orders','payments']
  LOOP EXECUTE format('CREATE TRIGGER %I BEFORE UPDATE ON %I FOR EACH ROW EXECUTE FUNCTION set_updated_at()', t || '_updated', t);
  END LOOP;
END $$;

-- ═════ 002_catalog_views.sql ═════
-- Estoque comprometido por checkouts em andamento (some sozinho quando a reserva vence).
CREATE VIEW active_reservations AS
SELECT o.id AS order_id, oi.product_id, oi.variant_id, oi.quantity
FROM orders o JOIN order_items oi ON oi.order_id = o.id
WHERE o.status = 'open' AND o.reserved_until > now();

-- Preço vigente, promoção ativa, estoque disponível e vendas confirmadas por produto.
CREATE VIEW product_catalog AS
SELECT p.id, p.sku, p.slug, p.name, p.short_description, p.description, p.category_id,
       c.name AS category_name, c.slug AS category_slug,
       p.price_cents, p.low_stock_threshold, p.width_cm, p.height_cm, p.depth_cm, p.weight_kg,
       p.material, p.status, p.is_demo, p.created_at,
       promo.promo_price_cents, promo.ends_at AS promo_ends_at,
       COALESCE(promo.promo_price_cents, p.price_cents) AS effective_price_cents,
       CASE WHEN promo.promo_price_cents IS NOT NULL
            THEN round((p.price_cents - promo.promo_price_cents) * 100.0 / p.price_cents)::int ELSE 0 END AS discount_percent,
       v.n > 0 AS has_variants,
       CASE WHEN v.n > 0 THEN v.stock ELSE p.stock END AS stock,
       GREATEST(CASE WHEN v.n > 0 THEN v.stock ELSE p.stock END - r.qty, 0) AS available,
       s.sold,
       (p.status = 'active' AND c.active) AS visible,
       img.url AS image_url, img2.url AS hover_image_url
FROM products p
JOIN categories c ON c.id = p.category_id
CROSS JOIN LATERAL (SELECT count(*)::int AS n, COALESCE(sum(stock),0)::int AS stock
                    FROM product_variants WHERE product_id = p.id AND active) v
CROSS JOIN LATERAL (SELECT COALESCE(sum(quantity),0)::int AS qty FROM active_reservations WHERE product_id = p.id) r
CROSS JOIN LATERAL (SELECT COALESCE(sum(oi.quantity),0)::int AS sold FROM order_items oi
                    JOIN orders o ON o.id = oi.order_id WHERE oi.product_id = p.id AND o.status = 'confirmed') s
LEFT JOIN LATERAL (
  SELECT x.price AS promo_price_cents, x.ends_at FROM (
    SELECT CASE WHEN pr.discount_type = 'percent' THEN round(p.price_cents * (100 - pr.discount_value) / 100.0)::int
                ELSE pr.discount_value END AS price, pr.ends_at
    FROM promotions pr
    WHERE pr.active AND pr.starts_at <= now() AND (pr.ends_at IS NULL OR pr.ends_at > now())
      AND (pr.product_id = p.id OR pr.category_id = p.category_id)) x
  WHERE x.price > 0 AND x.price < p.price_cents ORDER BY x.price LIMIT 1) promo ON true
LEFT JOIN LATERAL (SELECT url FROM product_images WHERE product_id = p.id ORDER BY sort_order, id LIMIT 1) img ON true
LEFT JOIN LATERAL (SELECT url FROM product_images WHERE product_id = p.id ORDER BY sort_order, id OFFSET 1 LIMIT 1) img2 ON true;

-- ═════ 003_demo_illustrations.sql ═════
-- Troca as fotos de demonstração (Unsplash) pelas ilustrações da própria loja.
-- Só mexe nos itens criados pelo seed: imagens e banners cadastrados pela equipe ficam como estão.
UPDATE product_images i
SET url = '/assets/images/ilustracoes/' || lower(p.sku) || CASE WHEN i.sort_order = 0 THEN '' ELSE '-detalhe' END || '.svg',
    alt = p.name || CASE WHEN i.sort_order = 0 THEN ': ilustração' ELSE ': detalhe da ilustração' END
FROM products p
WHERE p.id = i.product_id AND p.is_demo AND p.sku ~ '^DEMO-0(0[1-9]|1[0-9]|2[0-3])$'
  AND i.url LIKE 'https://images.unsplash.com/%';

UPDATE order_items o
SET image_url = '/assets/images/ilustracoes/' || lower(p.sku) || '.svg'
FROM products p
WHERE p.id = o.product_id AND p.is_demo AND p.sku ~ '^DEMO-0(0[1-9]|1[0-9]|2[0-3])$'
  AND o.image_url LIKE 'https://images.unsplash.com/%';

UPDATE banners SET image_url = '/assets/images/ilustracoes/banner-sala.svg' WHERE image_url LIKE 'https://images.unsplash.com/photo-1631679706909-1844bbd07221%';
UPDATE banners SET image_url = '/assets/images/ilustracoes/banner-sofas.svg' WHERE image_url LIKE 'https://images.unsplash.com/photo-1618221195710-dd6b41faaea6%';
UPDATE banners SET image_url = '/assets/images/ilustracoes/banner-cozinha.svg' WHERE image_url LIKE 'https://images.unsplash.com/photo-1600585152220-90363fe7e115%';

-- ═════ 004_pay_on_delivery.sql ═════
-- O pagamento passa a ser feito pessoalmente, na entrega. Sai tudo o que dependia do gateway:
-- tentativas de pagamento, webhooks, reserva temporária de estoque e status de cobrança.
-- Agora o pedido já nasce confirmado, baixa o estoque na hora, e paid_at registra quando a equipe recebeu.
DROP VIEW product_catalog;
DROP VIEW active_reservations;

-- Checkouts antigos que nunca foram pagos e pedidos reembolsados não são vendas.
UPDATE orders SET status = 'cancelled', payment_status = 'cancelled', fulfillment_status = 'cancelled' WHERE status IN ('open','refunded');

DROP TABLE webhook_events;
DROP TABLE payments;

DO $$ DECLARE c text; BEGIN
  FOR c IN SELECT conname FROM pg_constraint WHERE conrelid = 'orders'::regclass AND contype = 'c'
    AND (pg_get_constraintdef(oid) LIKE '%''open''%' OR pg_get_constraintdef(oid) LIKE '%paid_at%' OR pg_get_constraintdef(oid) LIKE '%payment_status%')
  LOOP EXECUTE format('ALTER TABLE orders DROP CONSTRAINT %I', c);
  END LOOP;
END $$;
ALTER TABLE orders
  DROP COLUMN payment_status, DROP COLUMN payment_method, DROP COLUMN public_id, DROP COLUMN reserved_until, DROP COLUMN needs_attention,
  ALTER COLUMN status SET DEFAULT 'confirmed',
  ADD CONSTRAINT orders_status_check CHECK (status IN ('confirmed','cancelled')),
  ADD CONSTRAINT orders_cancelled_check CHECK ((status = 'cancelled') = (fulfillment_status = 'cancelled'));
COMMENT ON COLUMN orders.paid_at IS 'Quando a equipe registrou o pagamento recebido pessoalmente. Nulo = a receber na entrega.';

-- Preço vigente, promoção ativa, estoque e vendas por produto.
CREATE VIEW product_catalog AS
SELECT p.id, p.sku, p.slug, p.name, p.short_description, p.description, p.category_id,
       c.name AS category_name, c.slug AS category_slug,
       p.price_cents, p.low_stock_threshold, p.width_cm, p.height_cm, p.depth_cm, p.weight_kg,
       p.material, p.status, p.is_demo, p.created_at,
       promo.promo_price_cents, promo.ends_at AS promo_ends_at,
       COALESCE(promo.promo_price_cents, p.price_cents) AS effective_price_cents,
       CASE WHEN promo.promo_price_cents IS NOT NULL
            THEN round((p.price_cents - promo.promo_price_cents) * 100.0 / p.price_cents)::int ELSE 0 END AS discount_percent,
       v.n > 0 AS has_variants,
       CASE WHEN v.n > 0 THEN v.stock ELSE p.stock END AS stock,
       CASE WHEN v.n > 0 THEN v.stock ELSE p.stock END AS available,
       s.sold,
       (p.status = 'active' AND c.active) AS visible,
       img.url AS image_url, img2.url AS hover_image_url
FROM products p
JOIN categories c ON c.id = p.category_id
CROSS JOIN LATERAL (SELECT count(*)::int AS n, COALESCE(sum(stock),0)::int AS stock
                    FROM product_variants WHERE product_id = p.id AND active) v
CROSS JOIN LATERAL (SELECT COALESCE(sum(oi.quantity),0)::int AS sold FROM order_items oi
                    JOIN orders o ON o.id = oi.order_id WHERE oi.product_id = p.id AND o.status = 'confirmed') s
LEFT JOIN LATERAL (
  SELECT x.price AS promo_price_cents, x.ends_at FROM (
    SELECT CASE WHEN pr.discount_type = 'percent' THEN round(p.price_cents * (100 - pr.discount_value) / 100.0)::int
                ELSE pr.discount_value END AS price, pr.ends_at
    FROM promotions pr
    WHERE pr.active AND pr.starts_at <= now() AND (pr.ends_at IS NULL OR pr.ends_at > now())
      AND (pr.product_id = p.id OR pr.category_id = p.category_id)) x
  WHERE x.price > 0 AND x.price < p.price_cents ORDER BY x.price LIMIT 1) promo ON true
LEFT JOIN LATERAL (SELECT url FROM product_images WHERE product_id = p.id ORDER BY sort_order, id LIMIT 1) img ON true
LEFT JOIN LATERAL (SELECT url FROM product_images WHERE product_id = p.id ORDER BY sort_order, id OFFSET 1 LIMIT 1) img2 ON true;

-- ═════ 005_whatsapp_cart.sql ═════
-- O carrinho passou a ser enviado ao WhatsApp da loja. O número de exemplo do seed poderia ser de um desconhecido:
-- ele é limpo aqui, e um número já trocado pela loja não é alterado.
UPDATE store_settings SET value = '', updated_at = now() WHERE key = 'whatsapp' AND value = '5511987654321';
-- Compras, frete e cupons saíram do site. Os registros antigos (orders, coupons, addresses, shipping_rates) ficam guardados, sem uso.

CREATE TABLE schema_migrations (name text PRIMARY KEY, applied_at timestamptz NOT NULL DEFAULT now());
INSERT INTO schema_migrations (name) VALUES ('001_initial_schema.sql'), ('002_catalog_views.sql'), ('003_demo_illustrations.sql'), ('004_pay_on_delivery.sql'), ('005_whatsapp_cart.sql');
COMMIT;
