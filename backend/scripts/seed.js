// Dados FICTÍCIOS de demonstração. Produtos ficam marcados com is_demo = true.
// Nenhum cliente, pedido ou venda é inventado: esses indicadores começam zerados de propósito.
import { assertEnv } from '../src/config/env.js';
import { many, one, pool, query, transaction } from '../src/config/db.js';
import { slugify, STATES } from '../src/utils/index.js';

const u = (id) => `https://images.unsplash.com/photo-${id}?auto=format&fit=crop&q=75&w=1200`;
/** Segunda foto: aproximação da mesma imagem, para mostrar o acabamento. */
const detail = (id, x = 0.5, y = 0.5) => `https://images.unsplash.com/photo-${id}?auto=format&fit=crop&crop=focalpoint&fp-x=${x}&fp-y=${y}&fp-z=2&q=75&w=1200&h=1000`;

const CATEGORIES = [
  ['Sofás', 'cat-sofas'], ['Quartos', 'cat-quartos'], ['Salas de Jantar', 'cat-jantar'], ['Armários', 'cat-armarios'],
  ['Painéis e Racks', 'cat-paineis'], ['Escritório', 'cat-escritorio'], ['Cozinhas', 'cat-cozinhas'], ['Decoração', 'cat-decoracao'],
];

// [categoria, nome, resumo, descrição, preço, desconto %, [L,A,P], kg, material, foto, foco do detalhe, estoque | variações]
const PRODUCTS = [
  ['Sofás', 'Sofá Vesta 3 Lugares', 'Couro caramelo com costura aparente', 'Assento profundo e encosto firme em um sofá que melhora com o tempo. O couro ganha tom e textura próprios com o uso.', 499900, 40, [218, 84, 92], 62, 'Couro natural, estrutura em eucalipto e espuma D33', '1540574163026-643ea20ade25', [0.35, 0.55], 6],
  ['Sofás', 'Sofá Oliva 3 Lugares', 'Veludo e pés torneados em madeira', 'Linhas retas, braços estreitos e três almofadas de assento removíveis. Ocupa pouco e acomoda bem.', 389900, 0, [212, 82, 88], 54, 'Veludo de poliéster, estrutura em pinus tratado', '1555041469-a586c61ea9bc', [0.25, 0.55], [['Verde-oliva', '#3F5B4B', 0, 5], ['Areia', '#D9C9B4', 0, 4], ['Terracota', '#A65A3A', 15000, 2]]],
  ['Sofás', 'Sofá Ateliê Capitonê', 'Encosto em capitonê e tecido cinza', 'Um clássico em proporção compacta, com capitonê feito à mão e tecido de trama fechada, fácil de limpar.', 329900, 15, [196, 86, 85], 48, 'Linho misto, estrutura em eucalipto', '1493663284031-b7e3aefcae8e', [0.45, 0.6], 4],
  ['Sofás', 'Poltrona Aurora com Puff', 'Mostarda, com puff para os pés', 'O canto de leitura pronto: encosto alto, abas laterais e puff do mesmo tecido.', 189900, 20, [78, 102, 84], 24, 'Tecido bouclé, pés em madeira maciça', '1550226891-ef816aed4a98', [0.45, 0.5], 7],
  ['Quartos', 'Cama Serena Queen', 'Cabeceira estofada em tom de linho', 'Cabeceira alta e macia, base sólida e nenhum rangido. Compatível com colchões queen de 158 × 198 cm.', 299900, 25, [168, 125, 212], 70, 'Linho misto, estrutura em MDF e pinus', '1588046130717-0eb0c9a3ba15', [0.5, 0.4], 5],
  ['Quartos', 'Cama Bosque Casal', 'Estofada, com atmosfera acolhedora', 'Desenho baixo e cantos arredondados para quartos onde o conforto vem primeiro.', 249900, 0, [148, 110, 205], 60, 'Tecido suede, estrutura em pinus', '1615874959474-d609969a20ed', [0.5, 0.65], 4],
  ['Quartos', 'Mesa de Cabeceira Nó', 'Nicho aberto em madeira clara', 'Espaço para o livro da vez e para o que não pode sair de perto. Bordas arredondadas e acabamento fosco.', 59900, 0, [48, 52, 38], 11, 'Madeira maciça com verniz fosco', '1532372320572-cda25653a26d', [0.5, 0.7], 14],
  ['Salas de Jantar', 'Mesa Clareira 6 Lugares', 'Tampo em madeira para reunir todo mundo', 'Tampo espesso de veio aparente e base recuada, que deixa espaço livre para as pernas de quem senta nas pontas.', 349900, 35, [180, 76, 95], 58, 'Madeira maciça de reflorestamento', '1604578762246-41134e37f9cc', [0.5, 0.75], 5],
  ['Salas de Jantar', 'Mesa Redonda Lune', 'Tampo branco com pés em madeira', 'Para cozinhas e salas menores: quatro pessoas sentam com folga em pouco mais de um metro.', 119900, 0, [110, 75, 110], 22, 'MDF laqueado e pés em faia', '1533090481720-856c6e3c1fdc', [0.45, 0.35], 9],
  ['Salas de Jantar', 'Cadeira Alba Estofada', 'Encosto envolvente e pés em carvalho', 'Assento macio que sustenta conversas longas depois do jantar. Vendida por unidade.', 64900, 10, [54, 88, 58], 8, 'Tecido trama cinza, pés em carvalho', '1598300042247-d088f8ab3a91', [0.5, 0.35], 24],
  ['Salas de Jantar', 'Cadeira Pétala', 'Concha moldada com base metálica', 'Leve, empilhável e fácil de limpar. Funciona na sala de jantar, na varanda e no escritório.', 32900, 0, [47, 82, 52], 5, 'Polipropileno e aço com pintura eletrostática', '1551298370-9d3d53740c72', [0.45, 0.7], [['Mostarda', '#D9A21B', 0, 18], ['Sálvia', '#A3A48C', 0, 12], ['Rosé', '#C9A79C', 0, 0]]],
  ['Armários', 'Guarda-Roupa Cedro 2 Portas', 'Portas lisas com veio de madeira', 'Interior com cabideiro, quatro prateleiras e dois gavetões. Puxador embutido, sem saliências.', 279900, 30, [120, 210, 58], 86, 'MDF com lâmina natural de cedro', '1558997519-83ea9252edf8', [0.5, 0.45], 3],
  ['Armários', 'Armário Torre Nichos', 'Duas portas e nichos centrais', 'Coluna estreita que organiza muito em pouca parede. Os nichos abertos deixam à mão o que você usa todo dia.', 159900, 0, [80, 200, 40], 52, 'MDP com acabamento carvalho', '1595428774223-ef52624120d2', [0.5, 0.4], 6],
  ['Painéis e Racks', 'Painel Horizonte para TV', 'Painel suspenso com nichos, para TV de até 65"', 'Conjunto suspenso que libera o piso e esconde os cabos. Acompanha gabarito de instalação.', 229900, 45, [220, 160, 35], 64, 'MDF branco com detalhes amadeirados', '1594026112284-02bb6f3352fe', [0.7, 0.45], 5],
  ['Painéis e Racks', 'Rack Palha 1,80 m', 'Portas em palhinha natural', 'A palhinha traz textura e ventila os aparelhos. Duas portas de correr e nicho central.', 199900, 0, [180, 55, 42], 44, 'Carvalho e palhinha indiana natural', '1616046229478-9901c5536a45', [0.5, 0.65], 2],
  ['Escritório', 'Escrivaninha Rota', 'Tampo em madeira e cavaletes', 'Superfície ampla para monitor, caderno e café. Monta e desmonta sem ferramentas especiais.', 139900, 15, [150, 75, 70], 28, 'Tampo em carvalho, cavaletes em pinus', '1611269154421-4e27233ac5c7', [0.5, 0.6], 8],
  ['Escritório', 'Mesa de Trabalho Norte', 'Tampo claro com regulagem de altura', 'Trabalhe sentado ou em pé. O regulador manual vai de 72 a 110 cm, em etapas firmes.', 179900, 0, [140, 110, 70], 34, 'MDP e aço carbono', '1518455027359-f3f8164ba6bd', [0.55, 0.45], 6],
  ['Escritório', 'Cadeira Giro', 'Base giratória e assento em trama natural', 'Presença discreta para o home office, com assento largo e giro silencioso.', 89900, 0, [62, 78, 60], 13, 'Tecido reciclado, base em aço cromado', '1580480055273-228ff5388ef8', [0.5, 0.45], 10],
  ['Cozinhas', 'Cozinha Modulada Grafite', 'Módulos inferiores em L com tampo', 'Gavetões com amortecimento, módulo para forno e cantoneira aproveitada. Medidas sob consulta.', 899900, 20, [320, 90, 60], 210, 'MDF grafite fosco e puxadores cava', '1600489000022-c2086d79f9d4', [0.35, 0.65], 2],
  ['Cozinhas', 'Banqueta Serra', 'Assento quadrado em madeira clareada', 'Altura para bancadas de cozinha, com travessa para apoiar os pés. Vendida por unidade.', 27900, 0, [36, 65, 36], 5, 'Pinus maciço com lixamento fino', '1503602642458-232111445657', [0.5, 0.25], 20],
  ['Cozinhas', 'Banqueta Alta Nanquim', 'Concha preta com pés em madeira', 'O contraste entre preto e madeira resolve a ilha da cozinha. Vendida por unidade.', 45900, 10, [48, 104, 50], 7, 'Polipropileno, faia e aço', '1581539250439-c96689b516dd', [0.5, 0.35], 12],
  ['Decoração', 'Pendente Cobre', 'Cúpula escovada com luz quente', 'Luz direcionada para mesas e bancadas. Cabo regulável de até 1,5 m. Lâmpada E27 não inclusa.', 42900, 0, [30, 28, 30], 2.5, 'Alumínio com acabamento em cobre', '1540932239986-30128078f3c5', [0.45, 0.35], 15],
  ['Decoração', 'Luminária Foco', 'Braço articulado em metal fosco', 'Aponte a luz para onde a leitura está. Base pesada, que não tomba.', 24900, 25, [20, 48, 34], 2, 'Aço com pintura fosca', '1507473885765-e6ed057f782c', [0.65, 0.3], 16],
];

const BANNERS = [
  ['1631679706909-1844bbd07221', 'Transforme seu lar com a Modumax!', 'Conforto, qualidade e design em um só lugar.', 'Até 45% OFF em móveis selecionados', 'Ver promoções', '/produtos?promo=1'],
  ['1618221195710-dd6b41faaea6', 'Salas que convidam a ficar', 'Sofás de assento profundo e tecidos que envelhecem bem.', '', 'Conhecer os sofás', '/produtos?category=sofas'],
  ['1600585152220-90363fe7e115', 'A cozinha no centro da casa', 'Módulos e banquetas para quem cozinha acompanhado.', '', 'Ver cozinhas', '/produtos?category=cozinhas'],
];

const REGIONS = [
  [['SP'], 9900, 90, 7], [['RJ', 'MG', 'ES', 'PR', 'SC'], 14900, 140, 10], [['RS', 'DF', 'GO', 'MS', 'MT'], 19900, 190, 14],
  [['BA', 'SE', 'AL', 'PE', 'PB', 'RN', 'CE', 'PI', 'MA'], 24900, 240, 18], [['TO', 'PA', 'AP', 'AM', 'RR', 'AC', 'RO'], 32900, 330, 25],
];

const SETTINGS = {
  company_name: 'Modumax Móveis', cnpj: '', phone: '(11) 98765-4321', whatsapp: '5511987654321', email: 'contato@modumax.com.br',
  address: 'Av. Exemplo, 123, São Paulo/SP', hours: 'Segunda a sexta, das 9h às 18h', instagram: '', facebook: '', youtube: '', tiktok: '', demo_mode: 'true',
};

/** catalog: false grava só configurações e frete (sem produtos, banners, cupom nem aviso de demonstração). */
export async function seed({ catalog = true } = {}) {
  // Configurações e frete são idempotentes; o catálogo só entra em um banco sem produtos.
  const settings = catalog ? SETTINGS : { ...SETTINGS, demo_mode: 'false' };
  for (const [k, v] of Object.entries(settings)) await query('INSERT INTO store_settings (key, value) VALUES ($1,$2) ON CONFLICT DO NOTHING', [k, v]);
  for (const [states, base, kg, days] of REGIONS) for (const uf of states) await query('INSERT INTO shipping_rates (state, base_cents, per_kg_cents, days) VALUES ($1,$2,$3,$4) ON CONFLICT DO NOTHING', [uf, base, kg, days]);
  if ((await many('SELECT state FROM shipping_rates')).length !== STATES.length) throw new Error('Tabela de frete incompleta.');
  if (!catalog) return '✔ configurações e frete iniciais gravados (sem catálogo de demonstração)';
  if (await one('SELECT 1 FROM products LIMIT 1')) return '✔ catálogo já existente, nada foi alterado';

  await transaction(async (db) => {
    const catIds = {};
    for (const [i, [name, icon]] of CATEGORIES.entries()) {
      catIds[name] = (await one('INSERT INTO categories (name, slug, icon, sort_order) VALUES ($1,$2,$3,$4) ON CONFLICT (slug) DO UPDATE SET name = EXCLUDED.name RETURNING id', [name, slugify(name), icon, i], db)).id;
    }
    for (const [i, [cat, name, short, desc, price, off, [w, h, d], kg, material, photo, focus, stock]] of PRODUCTS.entries()) {
      const variants = Array.isArray(stock) ? stock : [];
      const { id } = await one(`INSERT INTO products (sku, slug, name, short_description, description, category_id, price_cents, stock, width_cm, height_cm, depth_cm, weight_kg, material, is_demo, created_at)
        VALUES ($1,$2,$3,$4,$5,$6,$7,$8,$9,$10,$11,$12,$13,true, now() - make_interval(hours => $14)) RETURNING id`,
      [`DEMO-${String(i + 1).padStart(3, '0')}`, slugify(name), name, short, desc, catIds[cat], price, variants.length ? 0 : stock, w, h, d, kg, material, ((i * 7) % PRODUCTS.length) * 30], db);
      await query('INSERT INTO product_images (product_id, url, alt, sort_order) VALUES ($1,$2,$3,0), ($1,$4,$5,1)', [id, u(photo), `${name}: imagem ilustrativa`, detail(photo, ...focus), `${name}: detalhe do acabamento`], db);
      if (!variants.length) await query("INSERT INTO inventory_movements (product_id, type, quantity, stock_after, note) VALUES ($1,'initial',$2,$2,'Dados de teste')", [id, stock], db);
      for (const [n, [vName, hex, delta, vStock]] of variants.entries()) {
        const v = await one('INSERT INTO product_variants (product_id, name, color_hex, price_delta_cents, stock, sort_order) VALUES ($1,$2,$3,$4,$5,$6) RETURNING id', [id, vName, hex, delta, vStock, n], db);
        await query("INSERT INTO inventory_movements (product_id, variant_id, type, quantity, stock_after, note) VALUES ($1,$2,'initial',$3,$3,'Dados de teste')", [id, v.id, vStock], db);
      }
      if (off) await query("INSERT INTO promotions (name, product_id, discount_type, discount_value) VALUES ($1,$2,'percent',$3)", [`Oferta ${name}`, id, off], db);
    }
    for (const [i, [photo, ...b]] of BANNERS.entries()) await query('INSERT INTO banners (image_url, title, subtitle, promo_text, button_label, link_url, sort_order) VALUES ($1,$2,$3,$4,$5,$6,$7)', [`https://images.unsplash.com/photo-${photo}?auto=format&fit=crop&q=80&w=2000`, ...b, i], db);
    await query("INSERT INTO coupons (code, discount_type, discount_value, min_subtotal_cents) VALUES ('TESTE10','percent',10,50000) ON CONFLICT DO NOTHING", [], db);
  });
  return `✔ dados de teste: ${PRODUCTS.length} produtos, ${CATEGORIES.length} categorias, ${BANNERS.length} banners e cupom TESTE10`;
}

if (process.argv[1]?.endsWith('seed.js')) {
  try {
    assertEnv();
    console.log(await seed());
  } catch (err) {
    console.error(err.message);
    process.exitCode = 1;
  } finally {
    await pool.end();
  }
}
