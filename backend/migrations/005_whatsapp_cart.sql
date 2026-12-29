-- O carrinho passou a ser enviado ao WhatsApp da loja. O número de exemplo do seed poderia ser de um desconhecido:
-- ele é limpo aqui, e um número já trocado pela loja não é alterado.
UPDATE store_settings SET value = '', updated_at = now() WHERE key = 'whatsapp' AND value = '5511987654321';
-- Compras, frete e cupons saíram do site. Os registros antigos (orders, coupons, addresses, shipping_rates) ficam guardados, sem uso.
