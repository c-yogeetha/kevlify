import React, { useState, useEffect } from 'react';
import { Link, useNavigate } from 'react-router-dom';
import { useAuth } from '../context/AuthContext';

const EMAIL_PATTERN = /^[^\s@]+@[^\s@]+\.[^\s@]+$/;

function Login() {
    const [email, setEmail] = useState('');
    const [password, setPassword] = useState('');
    const [error, setError] = useState('');
    const [loading, setLoading] = useState(false);
    const { login, loginWithGoogle } = useAuth();
    const navigate = useNavigate();

    useEffect(() => {
        const clientId = import.meta.env.VITE_GOOGLE_CLIENT_ID;
        if (!clientId) return undefined;

        const script = document.createElement('script');
        script.src = 'https://accounts.google.com/gsi/client';
        script.async = true;
        script.defer = true;
        document.body.appendChild(script);

        script.onload = () => {
            const button = document.getElementById('googleSignInButton');
            if (window.google && button) {
                window.google.accounts.id.initialize({
                    client_id: clientId,
                    callback: handleGoogleResponse
                });
                window.google.accounts.id.renderButton(
                    button,
                    { theme: 'outline', size: 'large', width: 400, text: 'signin_with' }
                );
            }
        };

        script.onerror = () => setError('Google Sign-In could not load. Use email and password instead.');

        return () => {
            if (script.parentNode) script.parentNode.removeChild(script);
        };
    }, []);

    async function handleGoogleResponse(response) {
        setError('');
        setLoading(true);
        try {
            await loginWithGoogle(response.credential);
            navigate('/app');
        } catch (err) {
            setError(err.message || 'Google Sign-In failed. Please try again.');
        } finally {
            setLoading(false);
        }
    }

    async function handleSubmit(event) {
        event.preventDefault();
        if (loading) return;

        const normalizedEmail = email.trim().toLowerCase();
        if (!normalizedEmail) {
            setError('Enter your email address.');
            return;
        }
        if (!EMAIL_PATTERN.test(normalizedEmail)) {
            setError('Enter a valid email address.');
            return;
        }
        if (!password) {
            setError('Enter your password.');
            return;
        }
        if (password.length > 128) {
            setError('Password must be 128 characters or fewer.');
            return;
        }

        setError('');
        setLoading(true);
        try {
            await login(normalizedEmail, password);
            navigate('/app');
        } catch (err) {
            setError(err.message || 'Login failed. Check your credentials and try again.');
        } finally {
            setLoading(false);
        }
    }

    return (
        <article className="page auth-page">
            <section className="auth-card animate-fade-in">
                <div className="auth-header">
                    <img src="/images/logos/logo.png" alt="Kevlify Logo" className="auth-logo" />
                    <h1>Welcome Back</h1>
                    <p>Sign in to access your encrypted authenticator vault</p>
                </div>

                <form onSubmit={handleSubmit} className="auth-form" noValidate>
                    {error && (
                        <div id="login-error" className="error-message" role="alert" aria-live="polite">
                            {error}
                        </div>
                    )}

                    <div className="form-group">
                        <label htmlFor="email">Email</label>
                        <input
                            id="email"
                            type="email"
                            value={email}
                            onChange={(event) => {
                                setEmail(event.target.value);
                                if (error) setError('');
                            }}
                            placeholder="you@example.com"
                            required
                            autoComplete="email"
                            inputMode="email"
                            autoCapitalize="none"
                            spellCheck="false"
                            aria-invalid={Boolean(error)}
                            aria-describedby={error ? 'login-error' : undefined}
                        />
                    </div>

                    <div className="form-group">
                        <label htmlFor="password">Password</label>
                        <input
                            id="password"
                            type="password"
                            value={password}
                            onChange={(event) => {
                                setPassword(event.target.value);
                                if (error) setError('');
                            }}
                            placeholder="Enter your password"
                            required
                            autoComplete="current-password"
                            aria-invalid={Boolean(error)}
                            aria-describedby={error ? 'login-error' : undefined}
                        />
                    </div>

                    <button
                        type="submit"
                        className="std-btn primary full-width"
                        disabled={loading}
                        aria-busy={loading}
                    >
                        {loading ? 'Signing in...' : 'Sign In'}
                    </button>

                    {import.meta.env.VITE_GOOGLE_CLIENT_ID && (
                        <>
                            <div className="auth-divider"><span>OR</span></div>
                            <div id="googleSignInButton" className="google-signin-wrapper"></div>
                        </>
                    )}
                </form>

                <div className="auth-footer">
                    <p>
                        Don't have an account? <Link to="/register">Create one</Link>
                    </p>
                </div>
            </section>
        </article>
    );
}

export default Login;