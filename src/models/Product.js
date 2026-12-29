import mongoose from 'mongoose';

const productSchema = new mongoose.Schema(
    {
        name: {
            type: String,
            required: true,
            trim: true
        },

        slug: {
            type: String,
            unique: true,
            trim: true
        },

        sku: {
            type: String,
            trim: true
        },

        // Existing category name (backward compatibility)
        category: {
            type: String,
            required: true,
            trim: true
        },

        // Main category reference
        categoryId: {
            type: mongoose.Schema.Types.ObjectId,
            ref: 'Category',
            default: null
        },

        // Subcategory reference
        subcategoryId: {
            type: mongoose.Schema.Types.ObjectId,
            ref: 'Subcategory',
            default: null
        },

        shortDescription: {
            type: String,
            default: ''
        },

        description: {
            type: String,
            default: ''
        },

        price: {
            type: Number,
            default: 0,
            min: 0
        },

        compareAtPrice: {
            type: Number,
            default: 0,
            min: 0
        },

        stock: {
            type: Number,
            default: 0,
            min: 0
        },

        images: {
            type: [String],
            default: []
        },

        featured: {
            type: Boolean,
            default: false
        },

        active: {
            type: Boolean,
            default: true
        },

        specifications: [
            {
                label: String,
                value: String
            }
        ]
    },
    {
        timestamps: true
    }
);

// Automatically generate product slug
productSchema.pre('validate', function () {
    if (!this.slug && this.name) {
        this.slug =
            this.name
                .toLowerCase()
                .trim()
                .replace(/[^a-z0-9]+/g, '-')
                .replace(/(^-|-$)/g, '') +
            '-' +
            Math.random().toString(36).slice(2, 7);
    }
});

// Indexes for filtering
productSchema.index({ categoryId: 1 });
productSchema.index({ subcategoryId: 1 });
productSchema.index({ active: 1, featured: -1 });

export default mongoose.model('Product', productSchema);