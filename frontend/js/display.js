// O que a loja mostra nas páginas de produtos. Troque para true para voltar a exibir.
// Carrinho, checkout e pedidos sempre mostram item e valor: o cliente precisa saber o que está pagando.
export const SHOW_NAMES = false;
export const SHOW_PRICES = false;

/** Texto que identifica o produto: o nome ou, com os nomes ocultos, a descrição curta. */
export const productLabel = (p) => (SHOW_NAMES ? p.name : p.short_description || p.category_name || 'Móvel');
