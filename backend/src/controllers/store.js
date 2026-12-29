import { query } from '../config/db.js';
import * as catalog from '../models/catalog.js';
import * as cart from '../services/cart.js';
import { notFound } from '../utils/index.js';

export async function store(_req, res) {
  const [info, categories] = await Promise.all([catalog.storeInfo(), catalog.listCategories()]);
  res.json({ store: info, categories });
}

export async function home(_req, res) {
  const [banners, offers, news] = await Promise.all([
    catalog.activeBanners(),
    catalog.searchProducts({ promo: true, sort: 'discount', per_page: 8 }),
    catalog.searchProducts({ sort: 'newest', per_page: 4 }),
  ]);
  res.json({ banners, offers: offers.items, news: news.items });
}

export const products = async (req, res) => res.json(await catalog.searchProducts(req.valid.query));

export async function product(req, res) {
  const found = await catalog.getProductBySlug(req.valid.params.slug);
  if (!found) throw notFound('Produto');
  res.json(found);
}

export async function contact(req, res) {
  const { name, email, phone, subject, message } = req.valid.body;
  await query('INSERT INTO contact_messages (name, email, phone, subject, message) VALUES ($1,$2,$3,$4,$5)', [name, email, phone || null, subject, message]);
  res.status(201).json({ ok: true });
}

export const getCart = async (req, res) => res.json(await cart.summarize(await cart.resolveCart(req, res)));
export const addToCart = async (req, res) => res.status(201).json(await cart.addItem(req, res, req.valid.body));
export const updateCartItem = async (req, res) => res.json(await cart.updateItem(req, res, req.valid.params.id, req.valid.body.quantity));
export const removeCartItem = async (req, res) => res.json(await cart.removeItem(req, res, req.valid.params.id));
