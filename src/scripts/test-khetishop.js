import axios from "axios";
import * as cheerio from "cheerio";

const BASE_URL = "https://www.khetishop.com";

async function testWebsite() {
    try {
        const response = await axios.get(`${BASE_URL}/browse/seeds`, {
            headers: {
                "User-Agent": "Mozilla/5.0"
            },
            timeout: 20000
        });

        const $ = cheerio.load(response.data);

        const products = [];

        $('a[href*="/product/"]').each((_, element) => {
            const url = $(element).attr("href");

            if (url && !products.some(p => p.url === url)) {
                products.push({
                    url: new URL(url, BASE_URL).href
                });
            }
        });

        console.log("Website Status:", response.status);
        console.log("Product URLs Found:", products.length);
        console.log(products.slice(0, 10));

    } catch (error) {
        console.error("Error:", error.message);
    }
}

testWebsite();