
import axios from 'axios';
import * as cheerio from 'cheerio';
import fs from 'node:fs';
import path from 'node:path';

const URL =
    'https://www.khetishop.com/product/advance-30-msh2201-f1-hybrid-radish-seeds';

const OUTPUT_FILE = path.resolve(
    process.cwd(),
    'khetishop-price-debug.html'
);

const client = axios.create({
    timeout: 30000,
    headers: {
        'User-Agent':
            'Mozilla/5.0 (Windows NT 10.0; Win64; x64) AppleWebKit/537.36 (KHTML, like Gecko) Chrome/120 Safari/537.36',
        'Accept-Language': 'en-US,en;q=0.9',
        Accept: 'text/html,application/xhtml+xml,application/xml;q=0.9,*/*;q=0.8',
    },
});

function clean(value = '') {
    return String(value)
        .replace(/\s+/g, ' ')
        .trim();
}

function printSection(title) {
    console.log('\n');
    console.log('='.repeat(70));
    console.log(title);
    console.log('='.repeat(70));
}

async function main() {
    try {
        printSection('KHETISHOP PRICE DEBUGGER');

        console.log('Product URL:', URL);

        const response = await client.get(URL);

        console.log('HTTP Status:', response.status);
        console.log('Content Type:', response.headers['content-type']);

        const html = response.data;

        // Save original HTML for inspection
        fs.writeFileSync(
            OUTPUT_FILE,
            html,
            'utf8'
        );

        console.log('HTML saved:', OUTPUT_FILE);

        const $ = cheerio.load(html);

        // =========================================
        // 1. PRODUCT INFORMATION
        // =========================================

        printSection('PRODUCT INFORMATION');

        console.log('Page Title:', clean($('title').text()));
        console.log('H1:', clean($('h1').first().text()));

        console.log(
            'Meta Description:',
            clean($('meta[name="description"]').attr('content'))
        );

        // =========================================
        // 2. META PRICE
        // =========================================

        printSection('META PRICE INFORMATION');

        const metaSelectors = [
            'meta[property="product:price:amount"]',
            'meta[property="og:price:amount"]',
            'meta[property="product:price:currency"]',
            'meta[itemprop="price"]',
            'meta[name="twitter:data1"]',
        ];

        for (const selector of metaSelectors) {
            $(selector).each((_, element) => {
                console.log(
                    selector,
                    '=>',
                    $(element).attr('content')
                );
            });
        }

        // =========================================
        // 3. PRICE ELEMENTS
        // =========================================

        printSection('PRICE HTML ELEMENTS');

        const priceSelectors = [
            '[class*="price"]',
            '[id*="price"]',
            '[itemprop="price"]',
            '[data-price]',
            '[data-product-price]',
            '[class*="Price"]',
        ];

        const foundElements = new Set();

        for (const selector of priceSelectors) {
            $(selector).each((_, element) => {
                if (foundElements.has(element)) return;

                foundElements.add(element);

                console.log('\nSelector:', selector);

                console.log(
                    'Text:',
                    clean($(element).text())
                );

                console.log(
                    'HTML:',
                    $.html(element)?.slice(0, 2000)
                );
            });
        }

        // =========================================
        // 4. CURRENCY TEXT
        // =========================================

        printSection('RUPEE / PRICE TEXT');

        const bodyText = clean($('body').text());

        const currencyMatches = bodyText.match(
            /.{0,100}(?:₹|Rs\.?|INR|MRP).{0,150}/gi
        );

        if (currencyMatches?.length) {
            currencyMatches.forEach((item) => {
                console.log(item);
            });
        } else {
            console.log('No currency text found in initial HTML.');
        }

        // =========================================
        // 5. JSON-LD PRODUCT DATA
        // =========================================

        printSection('JSON-LD PRODUCT DATA');

        let jsonLdFound = false;

        $('script[type="application/ld+json"]').each(
            (_, element) => {
                try {
                    const parsed = JSON.parse(
                        $(element).contents().text()
                    );

                    const json = JSON.stringify(parsed);

                    if (/product|price|offers/i.test(json)) {
                        jsonLdFound = true;

                        console.log(
                            JSON.stringify(parsed, null, 2).slice(
                                0,
                                12000
                            )
                        );
                    }
                } catch {
                    console.log('Invalid JSON-LD block ignored.');
                }
            }
        );

        if (!jsonLdFound) {
            console.log('No useful JSON-LD product data found.');
        }

        // =========================================
        // 6. PRICE RELATED JAVASCRIPT
        // =========================================

        printSection('PRICE RELATED JAVASCRIPT');

        let scriptCount = 0;

        $('script').each((_, element) => {
            const script = $(element).html() || '';

            if (
                /price|amount|variant|product|currency/i.test(script)
            ) {
                scriptCount++;

                console.log(
                    '\nSCRIPT:',
                    script.slice(0, 4000)
                );
            }
        });

        console.log('\nRelated scripts found:', scriptCount);

        // =========================================
        // 7. PRODUCT DATA ATTRIBUTES
        // =========================================

        printSection('PRODUCT DATA ATTRIBUTES');

        $('[data-product], [data-product-id], [data-price], [data-variant-id]').each(
            (_, element) => {
                console.log(
                    $.html(element)?.slice(0, 2000)
                );
            }
        );

        // =========================================
        // 8. FINAL SUMMARY
        // =========================================

        printSection('DEBUG COMPLETED');

        console.log('Product URL:', URL);
        console.log('HTTP Status:', response.status);
        console.log('HTML Size:', html.length, 'characters');

        console.log('\nFiles created:');
        console.log('- khetishop-price-debug.html');

        console.log(
            '\nSend the PowerShell output and HTML file for price extraction analysis.'
        );

    } catch (error) {
        printSection('DEBUG ERROR');

        console.error('Message:', error.message);

        if (error.response) {
            console.error(
                'HTTP Status:',
                error.response.status
            );
        }

        if (error.code) {
            console.error('Error Code:', error.code);
        }
    }
}

main();
