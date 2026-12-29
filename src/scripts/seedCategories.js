import 'dotenv/config';
import mongoose from 'mongoose';
import connectDB from '../config/db.js';
import Category from '../models/Category.js';
import Subcategory from '../models/Subcategory.js';

const groups = {
  "Vegetable Seeds": [
    "Tomato Seeds",
    "Pumpkin Seeds",
    "Chilli Seeds",
    "Cucumber Seeds",
    "Brinjal Seeds",
    "Cauliflower Seeds",
    "Cabbage Seeds",
    "Okra Seeds",
    "Bottle Gourd Seeds",
    "Bitter Gourd Seeds",
    "Ridge Gourd Seeds",
    "Sponge Gourd Seeds",
    "Capsicum Seeds",
    "Broccoli Seeds",
    "French Bean Seeds"
  ],
  "Field & Cereal Seeds": [
    "Wheat Seeds",
    "Paddy Seeds",
    "Maize Seeds",
    "Mustard Seeds",
    "Barley Seeds",
    "Sorghum Seeds",
    "Pearl Millet Seeds",
    "Finger Millet Seeds",
    "Oats Seeds",
    "Cotton Seeds",
    "Soybean Seeds",
    "Groundnut Seeds",
    "Sesame Seeds",
    "Sunflower Seeds",
    "Safflower Seeds"
  ],
  "Fruit & Flower Seeds": [
    "Watermelon Seeds",
    "Muskmelon Seeds",
    "Papaya Seeds",
    "Marigold Seeds",
    "Sunflower Flower Seeds",
    "Zinnia Seeds",
    "Cosmos Seeds",
    "Petunia Seeds",
    "Aster Seeds",
    "Celosia Seeds"
  ],
  "Fertilizers & Plant Nutrition": [
    "Urea Fertilizers",
    "DAP Fertilizers",
    "NPK Fertilizers",
    "SSP Fertilizers",
    "MOP Fertilizers",
    "SOP Fertilizers",
    "Calcium Nitrate",
    "Magnesium Sulphate",
    "Zinc Sulphate",
    "Boron Fertilizers",
    "Iron Fertilizers",
    "Sulphur Fertilizers",
    "Water Soluble Fertilizers",
    "Organic Manure",
    "Vermicompost"
  ],
  "Insecticides & Pest Control": [
    "Systemic Insecticides",
    "Contact Insecticides",
    "Biological Insecticides",
    "Neem-Based Insecticides",
    "Aphid Control Products",
    "Whitefly Control Products",
    "Thrips Control Products",
    "Caterpillar Control Products",
    "Bollworm Control Products",
    "Termite Control Products",
    "Fruit Fly Control Products",
    "Mite Control Products",
    "Stem Borer Control Products",
    "Leaf Miner Control Products",
    "Soil Pest Control Products"
  ],
  "Herbicides & Weed Control": [
    "Pre-Emergent Herbicides",
    "Post-Emergent Herbicides",
    "Selective Herbicides",
    "Non-Selective Herbicides",
    "Grass Weed Control",
    "Broadleaf Weed Control",
    "Paddy Weed Control",
    "Wheat Weed Control",
    "Maize Weed Control",
    "Orchard Weed Control"
  ],
  "Fungicides & Disease Management": [
    "Systemic Fungicides",
    "Contact Fungicides",
    "Biological Fungicides",
    "Powdery Mildew Control",
    "Downy Mildew Control",
    "Leaf Spot Control",
    "Blight Control Products",
    "Rust Disease Control",
    "Root Rot Control",
    "Seed Treatment Fungicides"
  ],
  "Organic & Plant Growth": [
    "Bio-Fertilizers",
    "Bio-Pesticides",
    "Plant Growth Regulators",
    "Plant Growth Promoters",
    "Seaweed Extract",
    "Humic Acid",
    "Fulvic Acid",
    "Amino Acid Fertilizers",
    "Neem Oil & Neem Cake",
    "Soil Conditioners"
  ]
};
const slugify = value => value.toLowerCase().trim().replace(/[^a-z0-9]+/g, '-').replace(/(^-|-$)/g, '');
await connectDB();
for (const [categoryName, names] of Object.entries(groups)) {
  const category = await Category.findOneAndUpdate(
    { slug: slugify(categoryName) },
    { $set: { name: categoryName, slug: slugify(categoryName), description: `Agricultural products in ${categoryName}` }, $setOnInsert: { isActive: true } },
    { upsert: true, new: true, setDefaultsOnInsert: true }
  );
  for (const name of names) {
    await Subcategory.findOneAndUpdate(
      { category: category._id, slug: slugify(name) },
      { $set: { name, slug: slugify(name), isActive: true } },
      { upsert: true, new: true, setDefaultsOnInsert: true }
    );
  }
}
console.log(`Seeded ${Object.keys(groups).length} categories and ${Object.values(groups).flat().length} subcategories.`);
await mongoose.disconnect();
