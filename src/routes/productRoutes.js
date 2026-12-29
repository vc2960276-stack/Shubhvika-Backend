import { Router } from 'express';

import {
    listProducts,
    getProductFilters,
    getProduct,
    createProduct,
    updateProduct,
    deleteProduct
} from '../controllers/productController.js';

import { protect, adminOnly } from '../middleware/auth.js';
import { uploadProductImages } from '../middleware/imageUpload.js';

const router = Router();

// Public APIs
router.get('/filters', getProductFilters);
router.get('/', listProducts);
router.get('/:id', getProduct);

// Admin APIs
router.post('/images', protect, adminOnly, uploadProductImages, (req, res) => {
    const origin = `${req.protocol}://${req.get('host')}`;
    res.status(201).json({
        images: req.files.map((file) => `${origin}/uploads/${file.filename}`)
    });
});
router.post('/', protect, adminOnly, createProduct);
router.put('/:id', protect, adminOnly, updateProduct);
router.delete('/:id', protect, adminOnly, deleteProduct);

export default router;