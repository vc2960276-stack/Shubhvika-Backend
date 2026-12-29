
import 'dotenv/config';
import fs from 'node:fs';
import path from 'node:path';
import crypto from 'node:crypto';
import mongoose from 'mongoose';

import Product from '../models/Product.js';
import connectDB from '../config/db.js';

const INPUT_FILE = path.resolve(
    process.cwd(),
    'khetishop-products-1000.json'
);

const slugify = (value) =>
    String(value)
        .toLowerCase()
        .trim()
        .replace(/[^a-z0-9]+/g, '-')
        .replace(/^-|-$/g, '');

function makeSlug(product, index) {
    const base = slugify(product.name);
    const unique = crypto
        .createHash('md5')
        .update(product.sourceUrl || `${product.name}-${index}`)
        .digest('hex')
        .slice(0, 7);

    return `${base}-${unique}`;
}

function normalizeProduct(raw, index) {
    const name = String(raw.name || '').trim();
    const price = Number(raw.price);

    if (!name) {
        throw new Error('Product name missing');
    }

    if (!Number.isFinite(price) || price <= 0) {
        throw new Error('Valid price missing');
    }

    const images = [
        ...new Set(
            (Array.isArray(raw.images) ? raw.images : [])
                .filter(
                    image =>
                        typeof image === 'string' &&
                        /^https?:\/\//i.test(image)
                )
        )
    ].slice(0, 5);

    const specifications = [];

    if (raw.brand) {
        specifications.push({
            label: 'Brand',
            value: String(raw.brand)
        });
    }

    if (raw.packSize) {
        specifications.push({
            label: 'Pack Size',
            value: String(raw.packSize)
        });
    }

    if (raw.sourceUrl) {
        specifications.push({
            label: 'Source',
            value: String(raw.sourceUrl)
        });
    }

    return {
        name,
        slug: makeSlug(raw, index),
        sku: String(raw.sku || '').trim(),
        category: String(raw.category || 'Seeds'),
        categoryId: null,
        subcategoryId: null,
        shortDescription: String(
            raw.description || name
        ).slice(0, 250),
        description: String(raw.description || name),
        price,
        compareAtPrice: Number(raw.mrp) || 0,
        stock: 0,
        images,
        featured: false,
        active: true,
        specifications
    };
}

async function main() {
    try {
        if (!fs.existsSync(INPUT_FILE)) {
            throw new Error(`JSON file not found: ${INPUT_FILE}`);
        }

        const data = JSON.parse(
            fs.readFileSync(INPUT_FILE, 'utf8')
        );

        const products = Array.isArray(data)
            ? data
            : data.products;

        if (!Array.isArray(products)) {
            throw new Error('Products array missing in JSON');
        }

        console.log('Products in JSON:', products.length);

        if (products.length < 1000) {
            throw new Error(
                `Only ${products.length} products found. Extract 1000 products before importing.`
            );
        }

        await connectDB();

        let inserted = 0;
        let updated = 0;
        let skipped = 0;

        for (let i = 0; i < products.length; i++) {
            const raw = products[i];

            try {
                const item = normalizeProduct(raw, i);

                // Avoid duplicate imports by matching product name.
                let existing = await Product.findOne({
                    name: item.name
                });

                // SKU is a stronger match when available.
                if (item.sku) {
                    existing = await Product.findOne({
                        sku: item.sku
                    }) || existing;
                }

                if (existing) {
                    existing.name = item.name;
                    existing.sku = item.sku || existing.sku;
                    existing.category = item.category;
                    existing.shortDescription = item.shortDescription;
                    existing.description = item.description;
                    existing.price = item.price;
                    existing.images = item.images.length
                        ? item.images
                        : existing.images;
                    existing.specifications = item.specifications;
                    existing.active = true;

                    await existing.save();
                    updated++;
                } else {
                    await Product.create(item);
                    inserted++;
                }

                console.log(
                    `[${i + 1}/${products.length}] ${item.name}`
                );
            } catch (error) {
                skipped++;
                console.log(
                    `SKIPPED ${raw.name || i + 1}: ${error.message}`
                );
            }
        }

        console.log('\n========== IMPORT SUMMARY ==========');
        console.log('JSON products:', products.length);
        console.log('Inserted:', inserted);
        console.log('Updated:', updated);
        console.log('Skipped:', skipped);
        console.log(
            'Total in MongoDB:',
            await Product.countDocuments()
        );
        console.log('====================================');

    } catch (error) {
        console.error('IMPORT FAILED:', error.message);
        process.exitCode = 1;
    } finally {
        if (mongoose.connection.readyState) {
            await mongoose.disconnect();
        }
    }
}

main();
