import React, { useState } from 'react';
import { Link, useNavigate } from 'react-router-dom';
import { useAuth } from '../context/AuthContext';

const EMAIL_PATTERN = /^[^\s@]+@[^\s@]+\.[^\s@]+$/;

function Register() {
    const [email, setEmail] = useState('');
    const [password, setPassword] = useState('');
    const [confirmPassword, setConfirmPassword] = useState('');
    const [error, setError] = useState('');
    const [loading, setLoading] = useState(false);
    const { register } = useAuth();
    const navigate = useNavigate();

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
            setError('Enter a password.');
            return;
        }
        if (password.length < 8) {
            setError('Password must be at least 8 characters.');
            return;
        }
        if (password.length > 128) {
            setError('Password must be 128 characters or fewer.');
            return;
        }
        if (!confirmPassword) {
            setError('Confirm your password.');
            return;
        }
        if (password !== confirmPassword) {
            setError('Passwords do not match.');
            return;
        }

        setError('');
        setLoading(true);
        try {
            await register(normalizedEmail, password);
            navigate('/app');
        } catch (err) {
            setError(err.message || 'Registration failed. Please try again.');
        } finally {
            setLoading(false);
        }
    }

    return (
        <article className="page auth-page">
            <section className="auth-card animate-fade-in">
                <div className="auth-header">
                    <img src="/images/logos/logo.png" alt="Kevlify Logo" className="auth-logo" />
                    <h1>Create Account</h1>
                    <p>Create your account to set up an encrypted TOTP vault</p>
                </div>

                <form onSubmit={handleSubmit} className="auth-form" noValidate>
                    {error && (
                        <div id="register-error" className="error-message" role="alert" aria-live="polite">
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
                            aria-describedby={error ? 'register-error' : undefined}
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
                            placeholder="Minimum 8 characters"
                            required
                            autoComplete="new-password"
                            minLength={8}
                            maxLength={128}
                            aria-invalid={Boolean(error)}
                            aria-describedby={error ? 'register-error' : undefined}
                        />
                    </div>

                    <div className="form-group">
                        <label htmlFor="confirmPassword">Confirm Password</label>
                        <input
                            id="confirmPassword"
                            type="password"
                            value={confirmPassword}
                            onChange={(event) => {
                                setConfirmPassword(event.target.value);
                                if (error) setError('');
                            }}
                            placeholder="Repeat your password"
                            required
                            autoComplete="new-password"
                            maxLength={128}
                            aria-invalid={Boolean(error)}
                            aria-describedby={error ? 'register-error' : undefined}
                        />
                    </div>

                    <button
                        type="submit"
                        className="std-btn primary full-width"
                        disabled={loading}
                        aria-busy={loading}
                    >
                        {loading ? 'Creating account...' : 'Create Account'}
                    </button>
                </form>

                <div className="auth-footer">
                    <p>
                        Already have an account? <Link to="/login">Sign in</Link>
                    </p>
                </div>
            </section>
        </article>
    );
}

export default Register;