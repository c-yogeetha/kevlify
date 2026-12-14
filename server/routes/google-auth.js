const express = require('express');
const { OAuth2Client } = require('google-auth-library');
const { rateLimit } = require('express-rate-limit');
const { prepare } = require('../db/database');

const router = express.Router();
const googleLoginLimiter = rateLimit({
    windowMs: 15 * 60 * 1000,
    limit: 8,
    standardHeaders: 'draft-8',
    legacyHeaders: false,
    message: { error: 'Too many sign-in attempts. Please try again later.' },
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

const client = new OAuth2Client(process.env.GOOGLE_CLIENT_ID);

router.post('/google', googleLoginLimiter, async (req, res) => {
    const { credential } = req.body;

    try {
        const ticket = await client.verifyIdToken({
            idToken: credential,
            audience: process.env.GOOGLE_CLIENT_ID
        });

        const payload = ticket.getPayload();
        const { sub: googleId, email, email_verified: emailVerified } = payload;

        if (!email || emailVerified !== true) {
            return res.status(400).json({ error: 'Email not provided by Google' });
        }

        let user = await prepare('SELECT * FROM users WHERE google_id = ?').get(googleId);

        if (!user) {
            user = await prepare('SELECT * FROM users WHERE email = ? AND oauth_provider = ?').get(email, 'local');

            if (user) {
                return res.status(400).json({
                    error: 'Email already registered with password. Please log in with password first.'
                });
            }

            const result = await prepare(`
                INSERT INTO users (email, oauth_provider, google_id, role) 
                VALUES (?, 'google', ?, 'user')
            `).run(email, googleId);

            user = {
                id: result.lastInsertRowid,
                email,
                oauth_provider: 'google',
                google_id: googleId,
                role: 'user'
            };
        }

        await regenerateSession(req);
        req.session.userId = user.id;
        req.session.email = user.email;
        req.session.role = user.role;
        await saveSession(req);

        res.json({
            message: 'Login successful',
            user: { id: user.id, email: user.email, role: user.role }
        });
    } catch (error) {
        console.error('Google authentication failed:', error.message);
        res.status(401).json({ error: 'Invalid Google token' });
    }
});

module.exports = router;
