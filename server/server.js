require('dotenv').config();
const express = require('express');
const cors = require('cors');
const helmet = require('helmet');
const morgan = require('morgan');
const session = require('express-session');
const path = require('path');
const { Pool } = require('pg');
const PgSession = require('connect-pg-simple')(session);

const { initDatabase } = require('./db/database');

const authRoutes = require('./routes/auth');
const googleAuthRoutes = require('./routes/google-auth');
const accountRoutes = require('./routes/accounts');
const categoryRoutes = require('./routes/categories');
const backupRoutes = require('./routes/backup');
const adminRoutes = require('./routes/admin');

const app = express();
const PORT = process.env.PORT || 3001;
const isProduction = process.env.NODE_ENV === 'production';

if (isProduction && !process.env.SESSION_SECRET) {
    throw new Error('SESSION_SECRET must be configured in production.');
}
if (isProduction && !process.env.DATABASE_URL) {
    throw new Error('DATABASE_URL must point to a persistent PostgreSQL database in production.');
}

// CORS Configuration: only explicit origins are allowed in production.
const allowedOrigins = isProduction ? [] : [/^http:\/\/localhost:\d+$/];

if (process.env.CORS_ORIGINS) {
    process.env.CORS_ORIGINS.split(',').filter(Boolean).forEach(value => {
        const origin = value.trim();
        try {
            allowedOrigins.push(new URL(origin).origin);
        } catch {
            // Render's fromService property "host" is a hostname without a scheme.
            allowedOrigins.push(new URL('https://' + origin).origin);
        }
    });
}

const corsOptions = {
    origin: function (origin, callback) {
        // Allow requests with no origin (like mobile apps or curl requests)
        if (!origin) return callback(null, true);

        // Check against allowed origins
        const isAllowed = allowedOrigins.some(allowedOrigin => {
            if (allowedOrigin instanceof RegExp) {
                return allowedOrigin.test(origin);
            }
            return allowedOrigin === origin;
        });

        if (isAllowed) {
            callback(null, true);
        } else {
            console.log(`[CORS BLOCKED] Origin: ${origin} is not allowed`);
            callback(new Error('Not allowed by CORS'));
        }
    },
    credentials: true,
    methods: ['GET', 'POST', 'PUT', 'DELETE', 'OPTIONS'],
    allowedHeaders: ['Content-Type', 'Authorization', 'Cookie']
};

console.log('CORS Configured with custom logging function');

app.use(cors(corsOptions));

app.use(helmet({
    contentSecurityPolicy: isProduction ? undefined : false
}));

app.use(morgan(isProduction ? 'combined' : 'dev'));
app.use(express.json());

app.get('/api/health', (req, res) => {
    res.json({ status: 'ok' });
});

// Trust Render's proxy to correctly identify protocol (required for secure cookies)
app.set('trust proxy', 1);

const sessionPool = process.env.DATABASE_URL
    ? new Pool({
        connectionString: process.env.DATABASE_URL,
        ssl: { rejectUnauthorized: false }
    })
    : null;
const sessionStore = sessionPool
    ? new PgSession({ pool: sessionPool, createTableIfMissing: true, tableName: 'user_sessions' })
    : undefined;

app.use(session({
    ...(sessionStore ? { store: sessionStore } : {}),
    secret: process.env.SESSION_SECRET || 'dev-secret-change-me',
    resave: false,
    saveUninitialized: false,
    cookie: {
        secure: isProduction, // Must be true for SameSite=None
        httpOnly: true,
        // different domains (frontend/backend) require 'none' for cross-site cookies
        sameSite: isProduction ? 'none' : 'lax',
        maxAge: 24 * 60 * 60 * 1000
    }
}));

app.use('/api/auth', authRoutes);
app.use('/api/auth', googleAuthRoutes);
app.use('/api/accounts', accountRoutes);
app.use('/api/categories', categoryRoutes);
app.use('/api/backup', backupRoutes);
app.use('/api/admin', adminRoutes);

// if (isProduction) {
//     app.use(express.static(path.join(__dirname, '../client/dist')));
//     app.get('*', (req, res) => {
//         res.sendFile(path.join(__dirname, '../client/dist/index.html'));
//     });
// }

app.use((err, req, res, next) => {
    console.error(err.stack);
    res.status(500).json({ error: 'Something went wrong!' });
});

async function startServer() {
    try {
        await initDatabase();
        console.log('Database initialized');

        app.listen(PORT, () => {
            console.log(`Server running on port ${PORT} in ${isProduction ? 'production' : 'development'} mode`);
        });
    } catch (error) {
        console.error('Failed to start server:', error);
        process.exit(1);
    }
}

startServer();

module.exports = app;
