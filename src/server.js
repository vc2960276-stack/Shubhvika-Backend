
import 'dotenv/config';

import express from 'express';
import cors from 'cors';
import helmet from 'helmet';
import morgan from 'morgan';
import rateLimit from 'express-rate-limit';
import bcrypt from 'bcryptjs';

import connectDB from './config/db.js';
import User from './models/User.js';

import authRoutes from './routes/authRoutes.js';
import productRoutes from './routes/productRoutes.js';
import orderRoutes from './routes/orderRoutes.js';
import enquiryRoutes from './routes/enquiryRoutes.js';
import categoryRoutes from './routes/categoryRoutes.js';
import subcategoryRoutes from './routes/subcategoryRoutes.js';

import { uploadDirectory } from './middleware/imageUpload.js';

const app = express();

// ================= CONFIGURATION =================

const PORT = process.env.PORT || 5000;

const allowedOrigins = (
    process.env.CLIENT_URL || 'http://localhost:5173'
)
    .split(',')
    .map(origin => origin.trim());

// ================= MIDDLEWARE =================

app.use(helmet());

app.use(cors({
    origin: allowedOrigins,
    credentials: true
}));

app.use(express.json({ limit: '1mb' }));
app.use(express.urlencoded({ extended: true }));

app.use(morgan('combined'));

app.use('/uploads', express.static(uploadDirectory));

app.use('/api', rateLimit({
    windowMs: 15 * 60 * 1000,
    limit: 300,
    standardHeaders: true,
    legacyHeaders: false
}));

// ================= DATABASE INITIALIZATION =================

let dbPromise;

async function initializeDatabase() {
    if (!dbPromise) {
        dbPromise = (async () => {
            await connectDB();

            // Create default admin if it does not exist
            if (process.env.ADMIN_EMAIL && process.env.ADMIN_PASSWORD) {
                const email = process.env.ADMIN_EMAIL.toLowerCase();

                const existingAdmin = await User.findOne({ email });

                if (!existingAdmin) {
                    const hashedPassword = await bcrypt.hash(
                        process.env.ADMIN_PASSWORD,
                        12
                    );

                    await User.create({
                        name: process.env.ADMIN_NAME || 'Website Admin',
                        email,
                        password: hashedPassword,
                        role: 'admin'
                    });

                    console.log('Default admin created successfully');
                }
            }

            console.log('Database initialization completed');
        })().catch(error => {
            dbPromise = null;
            throw error;
        });
    }

    return dbPromise;
}

// ================= HEALTH CHECK =================

app.get('/api/health', async (req, res) => {
    try {
        await initializeDatabase();

        res.status(200).json({
            status: 'ok',
            service: 'Samriddhi Enterprises API',
            database: 'connected',
            environment: process.env.NODE_ENV
        });
    } catch (error) {
        console.error('Health check failed:', error);

        res.status(503).json({
            status: 'error',
            message: 'Database connection failed'
        });
    }
});

// ================= API ROUTES =================

app.use('/api/auth', authRoutes);

app.use('/api/products', productRoutes);

app.use('/api/categories', categoryRoutes);

app.use('/api/subcategories', subcategoryRoutes);

app.use('/api/orders', orderRoutes);

app.use('/api/enquiries', enquiryRoutes);

// ================= 404 HANDLER =================

app.use((req, res) => {
    res.status(404).json({
        success: false,
        message: 'API route not found'
    });
});

// ================= GLOBAL ERROR HANDLER =================

app.use((err, req, res, next) => {
    console.error('Server error:', err);

    res.status(err.status || 500).json({
        success: false,
        message: process.env.NODE_ENV === 'production'
            ? 'Internal server error'
            : err.message || 'Something went wrong'
    });
});

// ================= VERCEL HANDLER =================

// Vercel invokes the exported handler.
// Initialize MongoDB before processing API requests.

async function vercelHandler(req, res) {
    try {
        await initializeDatabase();
        return app(req, res);
    } catch (error) {
        console.error('Vercel initialization error:', error);

        return res.status(500).json({
            success: false,
            message: 'Backend initialization failed'
        });
    }
}

export default vercelHandler;

// ================= LOCAL DEVELOPMENT =================

if (!process.env.VERCEL) {
    initializeDatabase()
        .then(() => {
            app.listen(PORT, () => {
                console.log(`Server running at http://localhost:${PORT}`);
            });
        })
        .catch(error => {
            console.error('Server startup failed:', error);
            process.exit(1);
        });
}
