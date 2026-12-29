import { Router } from 'express';
import * as c from '../controllers/categoryController.js';
import { protect, adminOnly } from '../middleware/auth.js';
const r = Router();
r.get('/', c.listCategories);
r.post('/', protect, adminOnly, c.createCategory);
r.put('/:id', protect, adminOnly, c.updateCategory);
r.delete('/:id', protect, adminOnly, c.deleteCategory);
export default r;
