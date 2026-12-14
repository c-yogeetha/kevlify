const crypto = require('crypto');

const SAFE_METHODS = new Set(['GET', 'HEAD', 'OPTIONS']);

function issueCsrfToken(req, res) {
    if (!req.session.csrfToken) {
        req.session.csrfToken = crypto.randomBytes(32).toString('hex');
    }
    res.setHeader('Cache-Control', 'no-store');
    res.setHeader('Pragma', 'no-cache');
    req.session.save((error) => {
        if (error) {
            console.error('CSRF session persistence failed:', error.message);
            return res.status(500).json({ error: 'Could not initialize request security token.' });
        }
        return res.json({ csrfToken: req.session.csrfToken });
    });
}

function requireCsrf(req, res, next) {
    if (SAFE_METHODS.has(req.method)) return next();

    const expected = req.session?.csrfToken;
    const supplied = req.get('x-csrf-token');

    if (typeof expected !== 'string' || typeof supplied !== 'string') {
        return res.status(403).json({ error: 'Missing or invalid request security token. Refresh and retry.' });
    }

    const expectedBuffer = Buffer.from(expected, 'utf8');
    const suppliedBuffer = Buffer.from(supplied, 'utf8');
    if (expectedBuffer.length !== suppliedBuffer.length ||
        !crypto.timingSafeEqual(expectedBuffer, suppliedBuffer)) {
        return res.status(403).json({ error: 'Missing or invalid request security token. Refresh and retry.' });
    }

    return next();
}

module.exports = { issueCsrfToken, requireCsrf };
