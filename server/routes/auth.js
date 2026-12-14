const express = require('express');
const bcrypt = require('bcryptjs');
const { rateLimit } = require('express-rate-limit');
const { body, validationResult } = require('express-validator');
const { prepare } = require('../db/database');
const { requireAuth } = require('../middleware/auth');
const { issueCsrfToken } = require('../middleware/csrf');

const router = express.Router();

const loginLimiter = rateLimit({
    windowMs: 15 * 60 * 1000,
    limit: 8,
    standardHeaders: 'draft-8',
    legacyHeaders: false,
    skipSuccessfulRequests: true,
    message: { error: 'Too many sign-in attempts. Please try again later.' },
});

const registrationLimiter = rateLimit({
    windowMs: 60 * 60 * 1000,
    limit: 5,
    standardHeaders: 'draft-8',
    legacyHeaders: false,
    message: { error: 'Too many registration attempts. Please try again later.' },
});

function regenerateSession(req) {
    return new Promise((resolve, reject) => {
        req.session.regenerate((error) => error ? reject(error) : resolve());
    });
}

function saveSession(req) {
    return new Promise((resolve, reject) => {
        req.session.save((error) => error ? reject(error) : resolve());
    });
}

router.get('/csrf', issueCsrfToken);

router.post('/register', registrationLimiter, [
    body('email').isEmail().normalizeEmail(),
    body('password').isLength({ min: 8, max: 128 })
], async (req, res) => {
    const errors = validationResult(req);
    if (!errors.isEmpty()) {
        return res.status(400).json({ errors: errors.array() });
    }

    const { email, password } = req.body;

    try {
        const existingUser = await prepare('SELECT id FROM users WHERE email = ?').get(email);
        if (existingUser) {
            return res.status(400).json({ error: 'Email already registered' });
        }

        const passwordHash = await bcrypt.hash(password, 12);
        const result = await prepare('INSERT INTO users (email, password_hash) VALUES (?, ?)').run(email, passwordHash);

        await regenerateSession(req);
        req.session.userId = result.lastInsertRowid;
        req.session.email = email;
        req.session.role = 'user';
        await saveSession(req);

        return res.status(201).json({
            message: 'Registration successful',
            user: { id: result.lastInsertRowid, email, role: 'user' }
        });
    } catch (error) {
        console.error('Registration failed:', error.message);
        return res.status(500).json({ error: 'Registration failed' });
    }
});

router.post('/login', loginLimiter, [
    body('email').isEmail().normalizeEmail(),
    body('password').notEmpty().isLength({ max: 128 })
], async (req, res) => {
    const errors = validationResult(req);
    if (!errors.isEmpty()) {
        return res.status(400).json({ errors: errors.array() });
    }

    const { email, password } = req.body;

    try {
        const user = await prepare('SELECT * FROM users WHERE email = ?').get(email);
        if (!user || !user.password_hash) {
            return res.status(401).json({ error: 'Invalid credentials' });
        }

        const validPassword = await bcrypt.compare(password, user.password_hash);
        if (!validPassword) {
            return res.status(401).json({ error: 'Invalid credentials' });
        }

        await regenerateSession(req);
        req.session.userId = user.id;
        req.session.email = user.email;
        req.session.role = user.role;
        await saveSession(req);

        return res.json({
            message: 'Login successful',
            user: { id: user.id, email: user.email, role: user.role }
        });
    } catch (error) {
        console.error('Login failed:', error.message);
        return res.status(500).json({ error: 'Login failed' });
    }
});

router.post('/logout', (req, res) => {
    req.session.destroy((error) => {
        if (error) {
            return res.status(500).json({ error: 'Logout failed' });
        }
        res.clearCookie('kevlify.sid.v2', {
            path: '/',
            httpOnly: true,
            secure: process.env.NODE_ENV === 'production',
            sameSite: process.env.NODE_ENV === 'production' ? 'none' : 'lax',
        });
        return res.json({ message: 'Logged out successfully' });
    });
});

router.get('/me', requireAuth, async (req, res) => {
    try {
        const user = await prepare('SELECT id, email, role, created_at FROM users WHERE id = ?').get(req.session.userId);
        if (!user) {
            return res.status(404).json({ error: 'User not found' });
        }
        res.setHeader('Cache-Control', 'no-store');
        return res.json({ user });
    } catch (error) {
        console.error('Fetch current user failed:', error.message);
        return res.status(500).json({ error: 'Server error' });
    }
});

module.exports = router;
