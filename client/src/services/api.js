let API_BASE = import.meta.env.VITE_API_URL || '/api';

if (API_BASE !== '/api') {
    if (!API_BASE.startsWith('http')) {
        API_BASE = API_BASE.includes('.')
            ? `https://${API_BASE}`
            : `https://${API_BASE}.onrender.com`;
    }
    if (!API_BASE.endsWith('/api')) API_BASE = `${API_BASE}/api`;
}

async function getCsrfToken() {
    const response = await fetch(`${API_BASE}/auth/csrf`, {
        method: 'GET',
        credentials: 'include',
        cache: 'no-store',
        headers: { Accept: 'application/json' },
    });
    if (!response.ok) throw new Error('Could not initialize request security. Refresh and retry.');
    const result = await response.json();
    if (typeof result.csrfToken !== 'string' || result.csrfToken.length < 32) {
        throw new Error('The server returned an invalid request security token.');
    }
    return result.csrfToken;
}

async function request(endpoint, options = {}) {
    const method = String(options.method || 'GET').toUpperCase();
    const headers = {
        Accept: 'application/json',
        ...(options.body ? { 'Content-Type': 'application/json' } : {}),
        ...options.headers,
    };

    if (!['GET', 'HEAD', 'OPTIONS'].includes(method)) {
        headers['X-CSRF-Token'] = await getCsrfToken();
    }

    const response = await fetch(`${API_BASE}${endpoint}`, {
        ...options,
        method,
        headers,
        credentials: 'include',
        cache: 'no-store',
    });

    const text = await response.text();
    let data = {};
    try {
        data = text ? JSON.parse(text) : {};
    } catch {
        throw new Error('The server returned an invalid response. Please retry.');
    }

    if (!response.ok) {
        const validationError = Array.isArray(data.errors) ? data.errors[0] : null;
        const validationMessage = validationError?.path === 'email'
            ? 'Enter a valid email address.'
            : validationError?.path === 'password'
                ? 'Password must be between 8 and 128 characters.'
                : validationError?.msg;
        const message = data.error || validationMessage || `Request failed with status ${response.status}`;
        throw new Error(message);
    }

    return data;
}

const api = {
    get: (endpoint) => request(endpoint, { method: 'GET' }),
    post: (endpoint, body) => request(endpoint, { method: 'POST', body: JSON.stringify(body) }),
    put: (endpoint, body) => request(endpoint, { method: 'PUT', body: JSON.stringify(body) }),
    delete: (endpoint, body) => request(endpoint, { method: 'DELETE', ...(body ? { body: JSON.stringify(body) } : {}) }),
};

export default api;