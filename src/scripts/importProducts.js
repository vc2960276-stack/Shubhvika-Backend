
import 'dotenv/config';
import fs from 'node:fs';
import path from 'node:path';
import mongoose from 'mongoose';

import connectDB from '../config/db.js';
import Product from '../models/Product.js';

const INPUT_FILE = path.resolve(
  process.cwd(),
  process.argv[2] || 'khetishop-products-test.json'
);

const slugify = (value) =>
  String(value)
    .toLowerCase()
    .trim()
    .replace(/[^a-z0-9]+/g, '-')
    .replace(/^-|-$/g, '');

const clean = (value) =>
  typeof value === 'string' ? value.trim() : '';

function normalizeProduct(raw, index) {
  const name = clean(raw.name || raw.title);

  const category = clean(
    raw.category || 'Seeds'
  );

  const price = Number(raw.price);

  const images = Array.isArray(raw.images)
    ? raw.images
      .map((image) =>
        typeof image === 'string'
          ? image
          : image?.url || image?.src || ''
      )
      .filter((url) =>
        /^https?:\/\//i.test(url)
      )
    : [];

  // Do not import incomplete products
  if (!name) {
    throw new Error('Product name missing');
  }

  if (!Number.isFinite(price) || price <= 0) {
    throw new Error(
      'Valid price missing. Product skipped.'
    );
  }

  if (images.length === 0) {
    throw new Error(
      'Product image missing. Product skipped.'
    );
  }

  const specifications = [];

  if (clean(raw.brand)) {
    specifications.push({
      label: 'Brand',
      value: clean(raw.brand)
    });
  }

  if (raw.sku) {
    specifications.push({
      label: 'SKU',
      value: clean(raw.sku)
    });
  }

  return {
    name,
    slug: slugify(raw.slug || name) + '-' + (index + 1),
    sku: clean(raw.sku),
    category,
    shortDescription: clean(
      raw.shortDescription ||
      raw.description
    ).slice(0, 250),
    description: clean(raw.description),
    price,
    compareAtPrice: Number(raw.compareAtPrice) || 0,
    stock: Math.max(0, Number(raw.stock) || 0),
    images: [...new Set(images)],
    featured: false,
    active: true,
    specifications
  };
}

async function importProducts() {
  try {
    if (!fs.existsSync(INPUT_FILE)) {
      throw new Error(
        `JSON file not found: ${INPUT_FILE}`
      );
    }

    const json = JSON.parse(
      fs.readFileSync(INPUT_FILE, 'utf8')
    );

    const products = Array.isArray(json)
      ? json
      : json.products;

    if (!Array.isArray(products)) {
      throw new Error(
        'Invalid JSON: products array not found'
      );
    }

    await connectDB();

    let inserted = 0;
    let updated = 0;
    let skipped = 0;

    console.log('\nStarting product import...\n');

    for (let i = 0; i < products.length; i++) {
      try {
        const product = normalizeProduct(
          products[i],
          i
        );

        let existing = null;

        if (product.sku) {
          existing = await Product.findOne({
            sku: product.sku
          });
        }

        if (!existing) {
          existing = await Product.findOne({
            slug: product.slug
          });
        }

        if (existing) {
          Object.assign(existing, product);
          await existing.save();
          updated++;
          console.log('UPDATED:', product.name);
        } else {
          await Product.create(product);
          inserted++;
          console.log('INSERTED:', product.name);
        }

      } catch (error) {
        skipped++;

        console.log(
          `SKIPPED [${i + 1}]:`,
          error.message
        );
      }
    }

    console.log('\n==============================');
    console.log('PRODUCT IMPORT SUMMARY');
    console.log('==============================');
    console.log('Total:', products.length);
    console.log('Inserted:', inserted);
    console.log('Updated:', updated);
    console.log('Skipped:', skipped);
    console.log('==============================\n');

    console.log(
      'Check MongoDB Compass -> samriddhi_enterprises -> products'
    );

  } catch (error) {
    console.error(
      'IMPORT ERROR:',
      error.message
    );

    process.exitCode = 1;

  } finally {
    if (mongoose.connection.readyState) {
      await mongoose.disconnect();
    }
  }
}

importProducts();
