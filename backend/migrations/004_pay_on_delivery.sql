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
