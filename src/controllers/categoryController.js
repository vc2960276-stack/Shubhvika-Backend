import Category from '../models/Category.js';
import Subcategory from '../models/Subcategory.js';

const slugify = value => value.toLowerCase().trim().replace(/[^a-z0-9]+/g, '-').replace(/(^-|-$)/g, '');

export async function listCategories(req, res) {
  const filter = req.query.all === 'true' && req.user?.role === 'admin' ? {} : { isActive: true };
  const items = await Category.find(filter).sort({ name: 1 }).lean();
  res.json({ items });
}
export async function createCategory(req, res) {
  const { name, description = '', image = '' } = req.body;
  if (!name?.trim()) return res.status(400).json({ message: 'Category name is required' });
  const slug = slugify(name);
  const item = await Category.create({ name: name.trim(), slug, description, image });
  res.status(201).json({ item });
}
export async function updateCategory(req, res) {
  const data = { ...req.body };
  if (data.name) data.slug = slugify(data.name);
  const item = await Category.findByIdAndUpdate(req.params.id, data, { new: true, runValidators: true });
  if (!item) return res.status(404).json({ message: 'Category not found' });
  res.json({ item });
}
export async function deleteCategory(req, res) {
  const used = await Subcategory.exists({ category: req.params.id });
  if (used) return res.status(409).json({ message: 'This category has subcategories. Remove or move them first.' });
  await Category.findByIdAndDelete(req.params.id);
  res.json({ message: 'Category deleted' });
}
export async function listSubcategories(req, res) {
  const filter = { ...(req.params.categoryId ? { category: req.params.categoryId } : {}) };
  if (!(req.query.all === 'true' && req.user?.role === 'admin')) filter.isActive = true;
  const items = await Subcategory.find(filter).populate('category', 'name slug').sort({ name: 1 }).lean();
  res.json({ items });
}
export async function createSubcategory(req, res) {
  const { category, name, description = '', image = '' } = req.body;
  if (!category || !name?.trim()) return res.status(400).json({ message: 'Category and subcategory name are required' });
  if (!await Category.exists({ _id: category })) return res.status(400).json({ message: 'Selected category does not exist' });
  const item = await Subcategory.create({ category, name: name.trim(), slug: slugify(name), description, image });
  res.status(201).json({ item: await item.populate('category', 'name slug') });
}
export async function updateSubcategory(req, res) {
  const data = { ...req.body };
  if (data.name) data.slug = slugify(data.name);
  const item = await Subcategory.findByIdAndUpdate(req.params.id, data, { new: true, runValidators: true }).populate('category', 'name slug');
  if (!item) return res.status(404).json({ message: 'Subcategory not found' });
  res.json({ item });
}
export async function deleteSubcategory(req, res) {
  await Subcategory.findByIdAndDelete(req.params.id);
  res.json({ message: 'Subcategory deleted' });
}
