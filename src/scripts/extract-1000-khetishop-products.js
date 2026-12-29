
import axios from 'axios';
import * as cheerio from 'cheerio';
import fs from 'node:fs';
import path from 'node:path';

const BASE_URL = 'https://www.khetishop.com';

const START_URLS = [
    `${BASE_URL}/`,
    `${BASE_URL}/browse/seeds`,
];

const MAX_PRODUCTS = Math.max(
    1,
    Number(process.env.MAX_PRODUCTS || 1000)
);

const REQUEST_DELAY = 1500;
const MAX_LISTING_PAGES = 500;

const OUTPUT_FILE = path.resolve(
    process.cwd(),
    'khetishop-products-1000.json'
);

const PROGRESS_FILE = path.resolve(
    process.cwd(),
    'khetishop-extraction-progress.json'
);

const client = axios.create({
    timeout: 30000,
    maxRedirects: 5,
    headers: {
        'User-Agent':
            'Mozilla/5.0 (Windows NT 10.0; Win64; x64) AppleWebKit/537.36 Chrome/120 Safari/537.36',
        'Accept-Language': 'en-US,en;q=0.9',
    },
});

const sleep = (ms) =>
    new Promise((resolve) => setTimeout(resolve, ms));

const clean = (value = '') =>
    String(value).replace(/\s+/g, ' ').trim();

function absoluteUrl(value, base = BASE_URL) {
    if (!value) return '';

    try {
        const url = new URL(value, base);

        if (!['http:', 'https:'].includes(url.protocol)) {
            return '';
        }

        if (!url.hostname.endsWith('khetishop.com')) {
            return '';
        }

        url.hash = '';

        return url.href;
    } catch {
        return '';
    }
}

function normalizeUrl(url) {
    return url.split('?')[0].replace(/\/$/, '');
}

function isProductUrl(url) {
    return /\/product\//i.test(url);
}

function isListingUrl(url) {
    const pathname = new URL(url).pathname;

    return (
        /\/browse\//i.test(pathname) ||
        /\/category\//i.test(pathname) ||
        /\/collections?\//i.test(pathname) ||
        /\/shop\//i.test(pathname)
    );
}

// =======================================
// JSON-LD PRODUCT EXTRACTION
// =======================================

function getJsonLdProducts($) {
    const products = [];

    $('script[type="application/ld+json"]').each(
        (_, element) => {
            try {
                const data = JSON.parse(
                    $(element).contents().text()
                );

                const roots = Array.isArray(data)
                    ? data
                    : [data];

                for (const root of roots) {
                    const candidates = root?.['@graph']
                        ? root['@graph']
                        : [root];

                    for (const item of candidates) {
                        const type = item?.['@type'];

                        const isProduct =
                            type === 'Product' ||
                            (
                                Array.isArray(type) &&
                                type.includes('Product')
                            );

                        if (isProduct) {
                            products.push(item);
                        }
                    }
                }
            } catch {
                // Ignore invalid JSON-LD.
            }
        }
    );

    return products;
}

// =======================================
// CATEGORY AND PRODUCT URL EXTRACTION
// =======================================

function extractLinks(html, pageUrl) {
    const $ = cheerio.load(html);

    const productUrls = new Set();
    const listingUrls = new Set();

    $('a[href]').each((_, element) => {
        const href = $(element).attr('href');

        const url = absoluteUrl(href, pageUrl);

        if (!url) return;

        const normalized = normalizeUrl(url);

        if (isProductUrl(normalized)) {
            productUrls.add(normalized);
        } else if (isListingUrl(normalized)) {
            listingUrls.add(normalized);
        }
    });

    return {
        productUrls: [...productUrls],
        listingUrls: [...listingUrls],
    };
}

// =======================================
// PRICE EXTRACTION
// =======================================

function extractPrice(product) {
    const offers = product.offers || {};

    const offerList = Array.isArray(offers.offers)
        ? offers.offers
        : offers.offers
            ? [offers.offers]
            : [];

    const firstOffer = offerList[0] || {};

    const rawPrice =
        firstOffer.price ??
        offers.lowPrice ??
        offers.price ??
        null;

    const price = Number(
        String(rawPrice ?? '').replace(/[^\d.]/g, '')
    );

    return {
        price:
            Number.isFinite(price) && price > 0
                ? price
                : null,

        offers,
        offerList,
        firstOffer,
    };
}

// =======================================
// IMAGE EXTRACTION
// =======================================

function extractImages($, product, url) {
    const jsonImages = Array.isArray(product.image)
        ? product.image
        : product.image
            ? [product.image]
            : [];

    const candidates = [
        ...jsonImages.map((image) =>
            typeof image === 'string'
                ? image
                : image?.url || image?.contentUrl || ''
        ),

        $('meta[property="og:image"]').attr('content'),

        $('meta[name="twitter:image"]').attr('content'),
    ];

    return [
        ...new Set(
            candidates
                .map((image) => absoluteUrl(image, url))
                .filter(Boolean)
                .filter(
                    (image) =>
                        !/logo|icon|payment|placeholder|banner/i.test(
                            image
                        )
                )
        ),
    ].slice(0, 5);
}

// =======================================
// PRODUCT DETAIL EXTRACTION
// =======================================

function extractProduct(html, url) {
    const $ = cheerio.load(html);

    const product = getJsonLdProducts($)[0] || {};

    const {
        price,
        offers,
        offerList,
        firstOffer,
    } = extractPrice(product);

    const name = clean(
        product.name ||
        $('h1').first().text() ||
        $('meta[property="og:title"]').attr('content') ||
        ''
    );

    const description = clean(
        product.description ||
        $('meta[property="og:description"]').attr('content') ||
        $('meta[name="description"]').attr('content') ||
        ''
    );

    const brand =
        typeof product.brand === 'string'
            ? clean(product.brand)
            : clean(product.brand?.name || '');

    const images = extractImages(
        $,
        product,
        url
    );

    const variants = offerList.map((offer) => ({
        name: clean(offer.name || ''),
        price: Number(offer.price) || null,
        currency: offer.priceCurrency || 'INR',
        availability: offer.availability || '',
    }));

    return {
        name,

        sku: clean(product.sku || ''),

        brand,

        category: clean(
            Array.isArray(product.category)
                ? product.category.join(', ')
                : product.category || 'Seeds'
        ),

        description,

        price,

        mrp: null,

        currency:
            offers.priceCurrency ||
            firstOffer.priceCurrency ||
            'INR',

        packSize: clean(firstOffer.name || ''),

        variants,

        images,

        availability:
            firstOffer.availability ||
            offers.availability ||
            '',

        sourceUrl: url,

        source: 'KhetiShop',
    };
}

// =======================================
// SAVE PROGRESS
// =======================================

function saveProgress(state) {
    const data = {
        updatedAt: new Date().toISOString(),

        target: MAX_PRODUCTS,

        products: state.products,

        errors: state.errors,

        visitedListings: [
            ...state.visitedListings
        ],

        visitedProducts: [
            ...state.visitedProducts
        ],

        pendingListings: [
            ...state.pendingListings
        ],

        pendingProducts: [
            ...state.pendingProducts
        ],
    };

    fs.writeFileSync(
        PROGRESS_FILE,
        JSON.stringify(data, null, 2),
        'utf8'
    );
}

// =======================================
// LOAD PREVIOUS PROGRESS
// =======================================

function loadProgress() {
    const state = {
        products: [],
        errors: [],
        visitedListings: new Set(),
        visitedProducts: new Set(),
        pendingListings: new Set(
            START_URLS.map((url) => normalizeUrl(url))
        ),
        pendingProducts: new Set(),
    };

    if (!fs.existsSync(PROGRESS_FILE)) {
        return state;
    }

    try {
        const saved = JSON.parse(
            fs.readFileSync(PROGRESS_FILE, 'utf8')
        );

        state.products = saved.products || [];
        state.errors = saved.errors || [];

        (saved.visitedListings || []).forEach(
            (url) => state.visitedListings.add(url)
        );

        (saved.visitedProducts || []).forEach(
            (url) => state.visitedProducts.add(url)
        );

        (saved.pendingListings || []).forEach(
            (url) => state.pendingListings.add(url)
        );

        (saved.pendingProducts || []).forEach(
            (url) => state.pendingProducts.add(url)
        );

        console.log(
            `Previous progress loaded: ${state.products.length} products`
        );
    } catch {
        console.log(
            'Progress file invalid. Starting a fresh extraction.'
        );
    }

    return state;
}

// =======================================
// FETCH PAGE
// =======================================

async function fetchPage(url) {
    const response = await client.get(url);

    return response.data;
}

// =======================================
// MAIN EXTRACTION
// =======================================

async function main() {
    const state = loadProgress();

    console.log('\n================================');
    console.log('KHETISHOP 1000 PRODUCT EXTRACTOR');
    console.log('================================');

    console.log('Target:', MAX_PRODUCTS);

    console.log(
        'Already extracted:',
        state.products.length
    );

    let listingCount = 0;

    // Discover category and listing pages.
    while (
        state.pendingListings.size > 0 &&
        listingCount < MAX_LISTING_PAGES &&
        state.products.length +
        state.pendingProducts.size < MAX_PRODUCTS
    ) {
        const listingUrl =
            state.pendingListings.values().next().value;

        state.pendingListings.delete(listingUrl);

        if (
            !listingUrl ||
            state.visitedListings.has(listingUrl)
        ) {
            continue;
        }

        state.visitedListings.add(listingUrl);

        listingCount++;

        try {
            console.log(
                `\n[LISTING ${listingCount}] ${listingUrl}`
            );

            const html = await fetchPage(listingUrl);

            const links = extractLinks(
                html,
                listingUrl
            );

            for (const url of links.productUrls) {
                if (
                    !state.visitedProducts.has(url) &&
                    !state.pendingProducts.has(url)
                ) {
                    state.pendingProducts.add(url);
                }
            }

            for (const url of links.listingUrls) {
                if (
                    !state.visitedListings.has(url) &&
                    !state.pendingListings.has(url)
                ) {
                    state.pendingListings.add(url);
                }
            }

            console.log(
                'Product links found:',
                links.productUrls.length
            );

            console.log(
                'Category pages queued:',
                state.pendingListings.size
            );
        } catch (error) {
            state.errors.push({
                type: 'listing',
                url: listingUrl,
                error: error.message,
            });

            console.log(
                'Listing error:',
                error.message
            );
        }

        saveProgress(state);

        await sleep(REQUEST_DELAY);
    }

    console.log(
        '\nUnique product URLs:',
        state.pendingProducts.size
    );

    // Fetch individual product pages.
    while (
        state.pendingProducts.size > 0 &&
        state.products.length < MAX_PRODUCTS
    ) {
        const url =
            state.pendingProducts.values().next().value;

        state.pendingProducts.delete(url);

        if (
            !url ||
            state.visitedProducts.has(url)
        ) {
            continue;
        }

        state.visitedProducts.add(url);

        try {
            console.log(
                `\n[PRODUCT ${state.products.length + 1}/${MAX_PRODUCTS}]`
            );

            const html = await fetchPage(url);

            const product = extractProduct(
                html,
                url
            );

            if (!product.name) {
                throw new Error(
                    'Product name not found'
                );
            }

            state.products.push(product);

            console.log('Name:', product.name);

            console.log(
                'Price:',
                product.price ?? 'Not found'
            );

            console.log(
                'Pack:',
                product.packSize || 'Not found'
            );

            console.log(
                'Images:',
                product.images.length
            );
        } catch (error) {
            state.errors.push({
                type: 'product',
                url,
                error: error.message,
            });

            console.log(
                'Product error:',
                error.message
            );
        }

        saveProgress(state);

        await sleep(REQUEST_DELAY);
    }

    // =======================================
    // FINAL JSON
    // =======================================

    const result = {
        source: 'KhetiShop',

        extractedAt: new Date().toISOString(),

        target: MAX_PRODUCTS,

        total: state.products.length,

        listingPagesVisited:
            state.visitedListings.size,

        productPagesVisited:
            state.visitedProducts.size,

        products: state.products,

        errors: state.errors,

        note:
            state.products.length < MAX_PRODUCTS
                ? 'The discovered listing pages did not expose enough unique products to reach the target. Add verified category URLs.'
                : 'Target reached.',
    };

    fs.writeFileSync(
        OUTPUT_FILE,
        JSON.stringify(result, null, 2),
        'utf8'
    );

    saveProgress(state);

    console.log('\n================================');
    console.log('EXTRACTION COMPLETED');
    console.log('================================');

    console.log(
        'Products:',
        state.products.length
    );

    console.log(
        'Listing pages:',
        state.visitedListings.size
    );

    console.log(
        'Product pages:',
        state.visitedProducts.size
    );

    console.log(
        'Errors:',
        state.errors.length
    );

    console.log(
        'JSON:',
        OUTPUT_FILE
    );

    console.log(
        'Progress:',
        PROGRESS_FILE
    );

    if (state.products.length < MAX_PRODUCTS) {
        console.log(
            '\nTarget not reached. More verified category URLs are required.'
        );
    }
}

main().catch((error) => {
    console.error(
        '\nEXTRACTION FAILED:',
        error.message
    );

    process.exitCode = 1;
});
