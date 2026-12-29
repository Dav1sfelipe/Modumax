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
