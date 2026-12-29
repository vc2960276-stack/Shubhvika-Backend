import Product from '../models/Product.js';
import Category from '../models/Category.js';
import Subcategory from '../models/Subcategory.js';

const isObjectId = (id) => /^[0-9a-f]{24}$/i.test(id);

function addAndFilter(filter, condition) {
    filter.$and = [...(filter.$and || []), condition];
}

async function findProductById(id) {
    const product = isObjectId(id) ? await Product.findById(id) : null;
    return product || Product.collection.findOne({ _id: id });
}

export async function listProducts(req, res) {
    const {
        search,
        category,
        categoryId,
        subcategoryIds,
        brand,
        minPrice,
        maxPrice,
        featured,
        sort = 'newest',
        page = 1,
        limit = 12
    } = req.query;
    const filter = { active: true };
    if (categoryId && !isObjectId(categoryId)) {
        return res.status(400).json({ message: 'Invalid category filter' });
    }

    const selectedSubcategoryIds = (Array.isArray(subcategoryIds) ? subcategoryIds : [subcategoryIds])
        .filter(Boolean)
        .flatMap((value) => String(value).split(','))
        .filter(Boolean);
    if (selectedSubcategoryIds.some((id) => !isObjectId(id))) {
        return res.status(400).json({ message: 'Invalid subcategory filter' });
    }
    const minPriceValue = minPrice === undefined || minPrice === '' ? null : Number(minPrice);
    const maxPriceValue = maxPrice === undefined || maxPrice === '' ? null : Number(maxPrice);
    if (
        (minPriceValue !== null && (!Number.isFinite(minPriceValue) || minPriceValue < 0)) ||
        (maxPriceValue !== null && (!Number.isFinite(maxPriceValue) || maxPriceValue < 0)) ||
        (minPriceValue !== null && maxPriceValue !== null && minPriceValue > maxPriceValue)
    ) {
        return res.status(400).json({ message: 'Enter a valid minimum and maximum price range' });
    }

    if (categoryId) {
        const categoryOptions = [{ categoryId }];
        if (category) categoryOptions.push({ category, categoryId: null });
        addAndFilter(filter, { $or: categoryOptions });
    } else if (category) {
        filter.category = category;
    }
    if (selectedSubcategoryIds.length) {
        filter.subcategoryId = { $in: selectedSubcategoryIds };
    }
    if (brand) {
        const escapedBrand = String(brand).replace(/[.*+?^${}()|[\]\\]/g, '\\$&');
        addAndFilter(filter, {
            specifications: {
                $elemMatch: {
                    label: /^brand$/i,
                    value: new RegExp(`^${escapedBrand}$`, 'i')
                }
            }
        });
    }
    if (minPriceValue !== null || maxPriceValue !== null) {
        filter.price = {};
        if (minPriceValue !== null) filter.price.$gte = minPriceValue;
        if (maxPriceValue !== null) filter.price.$lte = maxPriceValue;
    }
    if (featured === 'true') filter.featured = true;
    if (search) {
        const searchRegex = new RegExp(
            String(search).replace(/[.*+?^${}()|[\]\\]/g, '\\$&'),
            'i'
        );
        addAndFilter(filter, {
            $or: [
                { name: searchRegex },
                { shortDescription: searchRegex },
                { description: searchRegex },
                { category: searchRegex },
                { sku: searchRegex },
                { specifications: { $elemMatch: { label: /^brand$/i, value: searchRegex } } }
            ]
        });
    }

    const currentPage = Math.max(1, Number(page));
    const pageSize = Math.min(48, Math.max(1, Number(limit)));
    const sortOptions = {
        newest: { featured: -1, createdAt: -1 },
        'price-asc': { price: 1, featured: -1, createdAt: -1 },
        'price-desc': { price: -1, featured: -1, createdAt: -1 },
        'name-asc': { name: 1, createdAt: -1 }
    };
    const [items, total] = await Promise.all([
        Product.find(filter)
            .sort(sortOptions[sort] || sortOptions.newest)
            .skip((currentPage - 1) * pageSize)
            .limit(pageSize),
        Product.countDocuments(filter)
    ]);

    res.json({
        items,
        total,
        page: currentPage,
        pages: Math.ceil(total / pageSize)
    });
}

export async function getProductFilters(req, res) {
    const { categoryId } = req.query;
    if (categoryId && !isObjectId(categoryId)) {
        return res.status(400).json({ message: 'Invalid category filter' });
    }

    const [categories, subcategories, [counts = {}]] = await Promise.all([
        Category.find({ isActive: true }).sort({ name: 1 }).lean(),
        Subcategory.find({
            isActive: true,
            ...(categoryId ? { category: categoryId } : {})
        }).populate('category', 'name slug').sort({ name: 1 }).lean(),
        Product.aggregate([
            { $match: { active: true } },
            {
                $facet: {
                    assignedCategories: [
                        { $match: { categoryId: { $ne: null } } },
                        { $group: { _id: '$categoryId', count: { $sum: 1 } } }
                    ],
                    legacyCategories: [
                        { $match: { categoryId: null } },
                        { $group: { _id: '$category', count: { $sum: 1 } } }
                    ],
                    assignedSubcategories: [
                        { $match: { subcategoryId: { $ne: null } } },
                        { $group: { _id: '$subcategoryId', count: { $sum: 1 } } }
                    ],
                    priceRange: [
                        { $group: { _id: null, min: { $min: '$price' }, max: { $max: '$price' } } }
                    ],
                    brands: [
                        { $unwind: '$specifications' },
                        { $match: { 'specifications.label': /^brand$/i, 'specifications.value': { $type: 'string', $ne: '' } } },
                        {
                            $group: {
                                _id: '$specifications.value',
                                products: { $addToSet: '$_id' }
                            }
                        },
                        {
                            $project: {
                                _id: 0,
                                name: '$_id',
                                count: { $size: '$products' }
                            }
                        },
                        { $sort: { name: 1 } }
                    ]
                }
            }
        ])
    ]);

    const assignedCategoryCounts = new Map(
        (counts.assignedCategories || []).map(({ _id, count }) => [String(_id), count])
    );
    const legacyCategoryCounts = new Map(
        (counts.legacyCategories || []).map(({ _id, count }) => [String(_id || ''), count])
    );
    const assignedSubcategoryCounts = new Map(
        (counts.assignedSubcategories || []).map(({ _id, count }) => [String(_id), count])
    );
    const categoryNames = new Set(categories.map((item) => item.name.trim().toLowerCase()));

    res.json({
        categories: categories
            .map((item) => ({
                ...item,
                count: (assignedCategoryCounts.get(String(item._id)) || 0) +
                    (legacyCategoryCounts.get(item.name) || 0)
            }))
            .filter((item) => item.count > 0),
        legacyCategories: (counts.legacyCategories || [])
            .filter(({ _id }) => _id && !categoryNames.has(String(_id).trim().toLowerCase()))
            .map(({ _id, count }) => ({ name: _id, count })),
        priceRange: counts.priceRange?.[0]
            ? { min: counts.priceRange[0].min || 0, max: counts.priceRange[0].max || 0 }
            : { min: 0, max: 0 },
        brands: counts.brands || [],
        subcategories: subcategories.map((item) => ({
            ...item,
            count: assignedSubcategoryCounts.get(String(item._id)) || 0
        }))
    });
}

async function validateCategoryAssignment(data) {
    if (data.categoryId === undefined && data.subcategoryId === undefined) return null;

    const categoryId = data.categoryId || null;
    const subcategoryId = data.subcategoryId || null;
    if (!categoryId && subcategoryId) {
        return 'Choose a category before assigning a subcategory';
    }
    if (categoryId) {
        if (!isObjectId(String(categoryId)) || !await Category.exists({ _id: categoryId, isActive: true })) {
            return 'Selected category does not exist or is inactive';
        }
    }
    if (subcategoryId) {
        if (!isObjectId(String(subcategoryId))) return 'Selected subcategory is invalid';
        const subcategory = await Subcategory.findOne({
            _id: subcategoryId,
            category: categoryId,
            isActive: true
        }).select('_id');
        if (!subcategory) return 'Selected subcategory does not belong to the selected category';
    }
    return null;
}

export async function getProduct(req, res) {
    const { id } = req.params;
    const item = isObjectId(id)
        ? await findProductById(id)
        : await Product.findOne({ slug: id });

    if (!item || !item.active) {
        return res.status(404).json({ message: 'Product not found' });
    }

    res.json({ item });
}

export async function createProduct(req, res) {
    const assignmentError = await validateCategoryAssignment(req.body);
    if (assignmentError) return res.status(400).json({ message: assignmentError });

    const item = await Product.create(req.body);
    res.status(201).json({ item });
}

export async function updateProduct(req, res) {
    const { id } = req.params;
    const assignmentError = await validateCategoryAssignment(req.body);
    if (assignmentError) return res.status(400).json({ message: assignmentError });

    let item = isObjectId(id)
        ? await Product.findByIdAndUpdate(id, req.body, { new: true, runValidators: true })
        : null;

    if (!item && isObjectId(id)) {
        const existing = await Product.collection.findOne({ _id: id });
        if (existing) {
            const updates = Object.fromEntries(
                Object.entries(req.body).filter(([key]) => (
                    key !== '_id' &&
                    key !== 'createdAt' &&
                    key !== 'updatedAt' &&
                    key !== '__v' &&
                    Boolean(Product.schema.path(key))
                ))
            );
            const validatedProduct = new Product({ ...existing, ...updates });
            await validatedProduct.validate();
            const validated = validatedProduct.toObject();
            const validatedUpdates = Object.fromEntries(
                Object.keys(updates).map((key) => [key, validated[key]])
            );

            await Product.collection.updateOne(
                { _id: id },
                { $set: { ...validatedUpdates, updatedAt: new Date() } }
            );
            item = await Product.collection.findOne({ _id: id });
        }
    }

    if (!item) {
        return res.status(404).json({ message: 'Product not found' });
    }

    res.json({ item });
}

export async function deleteProduct(req, res) {
    const { id } = req.params;
    let item = isObjectId(id)
        ? await Product.findByIdAndUpdate(id, { active: false }, { new: true })
        : null;

    if (!item && isObjectId(id)) {
        const result = await Product.collection.updateOne(
            { _id: id },
            { $set: { active: false, updatedAt: new Date() } }
        );
        if (result.matchedCount) {
            item = await Product.collection.findOne({ _id: id });
        }
    }

    if (!item) {
        return res.status(404).json({ message: 'Product not found' });
    }

    res.json({ message: 'Product archived' });
}
