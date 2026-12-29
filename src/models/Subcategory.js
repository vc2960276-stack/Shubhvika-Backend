import mongoose from 'mongoose';
const subcategorySchema = new mongoose.Schema({
  category: { type: mongoose.Schema.Types.ObjectId, ref: 'Category', required: true },
  name: { type: String, required: true, trim: true },
  slug: { type: String, required: true, lowercase: true, trim: true },
  description: { type: String, default: '' },
  image: { type: String, default: '' },
  isActive: { type: Boolean, default: true }
}, { timestamps: true });
subcategorySchema.index({ category: 1, slug: 1 }, { unique: true });
export default mongoose.model('Subcategory', subcategorySchema);
