
import axios from 'axios';
import * as cheerio from 'cheerio';
import fs from 'node:fs';
import path from 'node:path';

const START_URL = 'https://www.khetishop.com/browse/seeds';
const LIMIT = 20;

const OUTPUT_FILE = path.resolve(
    process.cwd(),
    'khetishop-products-test.json'
);

const delay = ms => new Promise(resolve => setTimeout(resolve, ms));

const client = axios.create({
    timeout: 30000,
    headers: {
        'User-Agent':
            'Mozilla/5.0 (Windows NT 10.0; Win64; x64) AppleWebKit/537.36 Chrome/120 Safari/537.36',
        'Accept-Language': 'en-US,en;q=0.9'
    }
});

function clean(value = '') {
    return String(value).replace(/\s+/g, ' ').trim();
}

function absoluteUrl(value, base) {
    if (!value) return '';

    try {
        return new URL(value, base).href;
    } catch {
        return '';
    }
}

function findProductJsonLd($) {
    let result = null;

    $('script[type="application/ld+json"]').each((_, el) => {
        try {
            const data = JSON.parse($(el).html() || '{}');
            const items = Array.isArray(data) ? data : [data];

            for (const item of items) {
                const graph = item['@graph'] || [item];

                const product = graph.find(x => {
                    const type = x?.['@type'];

                    return type === 'Product' ||
                        (Array.isArray(type) && type.includes('Product'));
                });

                if (product) {
                    result = product;
                    return false;
                }
            }
        } catch { }
    });

    return result;
}

async function getProductUrls() {
    console.log('Opening category page...');

    const { data } = await client.get(START_URL);
    const $ = cheerio.load(data);

    const urls = new Set();

    $('a[href*="/product/"]').each((_, el) => {
        const url = absoluteUrl($(el).attr('href'), START_URL);

        if (url && new URL(url).hostname.endsWith('khetishop.com')) {
            urls.add(url.split('?')[0].replace(/\/$/, ''));
        }
    });

    return [...urls].slice(0, LIMIT);
}

function extractProduct(html, url) {
    const $ = cheerio.load(html);
    const json = findProductJsonLd($) || {};

    const offers = json.offers || {};
    const offerList = Array.isArray(offers.offers)
        ? offers.offers
        : offers.offers
            ? [offers.offers]
            : [];

    // IMPORTANT: AggregateOffer uses lowPrice, not price.
    const firstOffer = offerList[0] || {};

    const price = Number(
        firstOffer.price ??
        offers.lowPrice ??
        $('[itemprop="price"]').attr('content') ??
        0
    );

    const variants = offerList.map(offer => ({
        name: clean(offer.name || ''),
        price: Number(offer.price || 0),
        currency: offer.priceCurrency || 'INR',
        availability: offer.availability || ''
    }));

    const imageValues = Array.isArray(json.image)
        ? json.image
        : json.image
            ? [json.image]
            : [];

    const images = [
        ...new Set(
            [
                ...imageValues,
                $('meta[property="og:image"]').attr('content'),
                ...$('img').map((_, el) => {
                    const img = $(el);

                    return (
                        img.attr('data-src') ||
                        img.attr('data-original') ||
                        img.attr('data-lazy-src') ||
                        img.attr('src')
                    );
                }).get()
            ]
                .map(image => absoluteUrl(
                    typeof image === 'string' ? image : image?.url,
                    url
                ))
                .filter(image =>
                    image &&
                    /^https?:\/\//i.test(image) &&
                    !/logo|icon|placeholder|payment/i.test(image)
                )
        )
    ];

    const brand = typeof json.brand === 'string'
        ? json.brand
        : json.brand?.name || '';

    const name = clean(
        json.name ||
        $('h1').first().text() ||
        $('meta[property="og:title"]').attr('content')
    );

    const description = clean(
        json.description ||
        $('meta[property="og:description"]').attr('content') ||
        ''
    );

    const sku = clean(json.sku || '');

    return {
        name,
        sku,
        brand,
        category: clean(json.category || 'Seeds'),
        description,

        price: Number.isFinite(price) ? price : 0,

        mrp: null,

        currency: offers.priceCurrency || 'INR',

        packSize: clean(firstOffer.name || ''),

        variants,

        images,

        availability: firstOffer.availability || '',

        sourceUrl: url,

        source: 'KhetiShop'
    };
}

async function main() {
    console.log('\n================================');
    console.log('KHETISHOP PRODUCT EXTRACTION');
    console.log('================================\n');

    const urls = await getProductUrls();

    console.log('Unique URLs:', urls.length);

    const products = [];
    const errors = [];

    for (let i = 0; i < urls.length; i++) {
        const url = urls[i];

        try {
            console.log(`\n[${i + 1}/${urls.length}] ${url}`);

            const response = await client.get(url);

            const product = extractProduct(response.data, url);

            if (!product.name) {
                throw new Error('Product name not found');
            }

            products.push(product);

            console.log('Name:', product.name);
            console.log('Price:', product.price || 'Not found');
            console.log('Pack:', product.packSize || 'Not found');
            console.log('Images:', product.images.length);

        } catch (error) {
            errors.push({
                url,
                error: error.message
            });

            console.log('ERROR:', error.message);
        }

        await delay(1000);
    }

    const result = {
        source: 'KhetiShop',
        extractedAt: new Date().toISOString(),
        total: products.length,
        products,
        errors
    };

    fs.writeFileSync(
        OUTPUT_FILE,
        JSON.stringify(result, null, 2),
        'utf8'
    );

    console.log('\n================================');
    console.log('EXTRACTION COMPLETED');
    console.log('================================');
    console.log('Products:', products.length);
    console.log('Errors:', errors.length);
    console.log('JSON:', OUTPUT_FILE);
}

main().catch(error => {
    console.error('Extraction failed:', error.message);
    process.exitCode = 1;
});
