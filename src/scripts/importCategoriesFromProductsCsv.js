import 'dotenv/config';
import fs from 'node:fs';
import mongoose from 'mongoose';
import connectDB from '../config/db.js';
import Category from '../models/Category.js';
import Product from '../models/Product.js';

const inputPath = process.argv.find((argument) => argument.toLowerCase().endsWith('.csv'));
const dryRun = process.argv.includes('--dry-run');

function parseCsv(source) {
    const rows = [];
    let row = [];
    let field = '';
    let quoted = false;

    for (let index = 0; index < source.length; index += 1) {
        const character = source[index];
        if (quoted) {
            if (character === '"' && source[index + 1] === '"') {
                field += '"';
                index += 1;
            } else if (character === '"') {
                quoted = false;
            } else {
                field += character;
            }
        } else if (character === '"' && field.length === 0) {
            quoted = true;
        } else if (character === ',') {
            row.push(field);
            field = '';
        } else if (character === '\n') {
            row.push(field.replace(/\r$/, ''));
            rows.push(row);
            row = [];
            field = '';
        } else {
            field += character;
        }
    }

    if (quoted) throw new Error('CSV contains an unterminated quoted field.');
    if (field.length || row.length) {
        row.push(field.replace(/\r$/, ''));
        rows.push(row);
    }
    return rows;
}

const slugify = (value) => value.toLowerCase().trim()
    .replace(/&/g, ' and ')
    .replace(/[^a-z0-9]+/g, '-')
    .replace(/^-|-$/g, '');

async function main() {
    if (!inputPath) throw new Error('Pass the products CSV path as an argument.');

    const rows = parseCsv(fs.readFileSync(inputPath, 'utf8').replace(/^\uFEFF/, ''));
    const headers = rows.shift() || [];
    const idIndex = headers.indexOf('_id');
    const categoryIndex = headers.indexOf('category');
    if (idIndex < 0 || categoryIndex < 0) {
        throw new Error('CSV must contain _id and category columns.');
    }

    const products = rows
        .map((values, index) => ({
            rowNumber: index + 2,
            id: (values[idIndex] || '').trim(),
            category: (values[categoryIndex] || '').trim(),
        }))
        .filter((product) => product.id || product.category);
    const invalidRows = products.filter(
        (product) => !/^[0-9a-f]{24}$/i.test(product.id) || !product.category
    );
    if (invalidRows.length) {
        throw new Error(
            `Invalid _id or empty category in CSV row(s): ${invalidRows.slice(0, 10).map((row) => row.rowNumber).join(', ')}`
        );
    }

    const categoryBySlug = new Map();
    for (const product of products) {
        const slug = slugify(product.category);
        if (!slug) throw new Error(`Could not create a category slug for "${product.category}".`);
        if (!categoryBySlug.has(slug)) {
            categoryBySlug.set(slug, product.category);
        } else if (categoryBySlug.get(slug) !== product.category) {
            throw new Error(`Multiple category names resolve to the same slug: ${slug}`);
        }
    }

    await connectDB();
    if (dryRun) {
        const matchingProducts = await Product.countDocuments({
            _id: { $in: products.map(({ id }) => new mongoose.Types.ObjectId(id)) },
        });
        if (matchingProducts !== products.length) {
            throw new Error(
                `Dry run stopped: ${products.length - matchingProducts} CSV product IDs do not exist in the database.`
            );
        }
        console.log(JSON.stringify({
            mode: 'DRY RUN — database was not changed',
            csvRows: products.length,
            matchingProducts,
            distinctTopLevelCategories: categoryBySlug.size,
            categories: [...categoryBySlug.values()],
            subcategories: 'None: the CSV has no subcategory column.',
        }, null, 2));
        return;
    }

    const categoryIds = new Map();
    for (const [slug, name] of categoryBySlug) {
        const category = await Category.findOneAndUpdate(
            { slug },
            {
                $set: { name, slug, isActive: true },
                $setOnInsert: { description: '' },
            },
            { upsert: true, new: true, setDefaultsOnInsert: true }
        ).select('_id');
        categoryIds.set(name, category._id);
    }

    const updates = products.map(({ id, category }) => ({
        updateOne: {
            filter: { _id: new mongoose.Types.ObjectId(id) },
            update: { $set: { categoryId: categoryIds.get(category) } },
        },
    }));
    const result = await Product.bulkWrite(updates, { ordered: false });

    console.log(JSON.stringify({
        mode: 'IMPORT COMPLETE',
        csvRows: products.length,
        categoriesCreatedOrUpdated: categoryIds.size,
        productsMatched: result.matchedCount,
        productsUpdated: result.modifiedCount,
        productsMissingFromDatabase: products.length - result.matchedCount,
        subcategories: 'None: the CSV has no subcategory column.',
    }, null, 2));
}

main()
    .catch((error) => {
        console.error('Category import failed:', error.message);
        process.exitCode = 1;
    })
    .finally(async () => {
        if (mongoose.connection.readyState) await mongoose.disconnect();
    });
