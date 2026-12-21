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
