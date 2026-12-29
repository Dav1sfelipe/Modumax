// O que a loja mostra nas páginas de produtos. Troque para true para voltar a exibir.
// Vale também para o carrinho e para a mensagem enviada ao WhatsApp, que identifica cada móvel pelo código.
export const SHOW_NAMES = false;
export const SHOW_PRICES = false;

/** Texto que identifica o produto: o nome ou, com os nomes ocultos, a descrição curta. */
export const productLabel = (p) => (SHOW_NAMES ? p.name : p.short_description || p.category_name || 'Móvel');
