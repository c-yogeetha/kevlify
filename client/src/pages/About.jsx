import React, { useEffect, useRef } from 'react';
import { Link } from 'react-router-dom';

function About() {
    const observerRef = useRef(null);

    useEffect(() => {
        observerRef.current = new IntersectionObserver(
            (entries) => {
                entries.forEach((entry) => {
                    if (entry.isIntersecting) {
                        entry.target.classList.add('visible');
                    }
                });
            },
            { threshold: 0.1 }
        );

        document.querySelectorAll('.scroll-reveal').forEach((el) => {
            observerRef.current.observe(el);
        });

        return () => observerRef.current?.disconnect();
    }, []);

    return (
        <article className="landing-page">
            <section className="page-hero">
                <div className="hero-background">
                    <div className="hero-gradient"></div>
                </div>
                <div className="page-hero-content scroll-reveal">
                    <span className="section-label">About Kevlify</span>
                    <h1>Building security for everyone</h1>
                    <p>
                        A free, open-source two-factor authentication app designed with
                        privacy and security at its core.
                    </p>
                </div>
            </section>

            <section className="content-section">
                <div className="two-column-layout">
                    <div className="column-text scroll-reveal">
                        <span className="section-label">Mission</span>
                        <h2>What is Kevlify?</h2>
                        <p>
                            Kevlify is a web-based TOTP authenticator. It generates time-based one-time
                            passwords using the secret stored inside your locally unlocked encrypted vault.
                        </p>
                        <p>
                            The browser encrypts the full vault before synchronizing it with the backend.
                            The backend stores a validated encrypted envelope; decryption takes place in
                            your browser after you enter your separate vault passphrase.
                        </p>
                        <p>
                            Our mission is to make strong authentication accessible to everyone
                            while maintaining the highest standards of privacy and security.
                        </p>
                    </div>
                    <div className="column-visual scroll-reveal">
                        <img
                            src="/images/logos/logo.png"
                            alt="Kevlify logo - blue shield emblem representing secure authentication"
                            className="about-logo-image"
                        />
                    </div>
                </div>
            </section>

            <section className="features-highlight-section">
                <div className="section-header scroll-reveal">
                    <span className="section-label">Capabilities</span>
                    <h2>Key Features</h2>
                </div>

                <div className="highlight-grid">
                    <div className="highlight-card scroll-reveal">
                        <div className="highlight-number">01</div>
                        <h3>Compatibility</h3>
                        <p>
                            Works with services that support standard TOTP authenticator codes. HOTP
                            and Steam code generation are not enabled in the current web release.
                        </p>
                    </div>

                    <div className="highlight-card scroll-reveal">
                        <div className="highlight-number">02</div>
                        <h3>Backup & Restore</h3>
                        <p>
                            Export backup files protected with a password-derived AES-GCM key. Keep the
                            backup password safe; it is needed to restore the file.
                        </p>
                    </div>

                    <div className="highlight-card scroll-reveal">
                        <div className="highlight-number">03</div>
                        <h3>Dark Mode</h3>
                        <p>
                            Beautiful material design inspired interface in a comfortable
                            dark theme for day and night use.
                        </p>
                    </div>

                    <div className="highlight-card scroll-reveal">
                        <div className="highlight-number">04</div>
                        <h3>Service Icons</h3>
                        <p>
                            Find your authenticators easily with automatically matched
                            brand logos for popular services.
                        </p>
                    </div>

                    <div className="highlight-card scroll-reveal">
                        <div className="highlight-number">05</div>
                        <h3>Categories</h3>
                        <p>
                            Organize your authenticators into custom categories for
                            quick access and better organization.
                        </p>
                    </div>

                    <div className="highlight-card scroll-reveal">
                        <div className="highlight-number">06</div>
                        <h3>Encrypted Vault</h3>
                        <p>
                            AES-256-GCM encrypts the vault in the browser. PBKDF2-HMAC-SHA-256 derives the
                            wrapping key from a separate vault passphrase. No independent third-party security
                            audit has been completed.
                        </p>
                    </div>
                </div>
            </section>

            <section className="security-deep-section">
                <div className="two-column-layout reverse">
                    <div className="column-visual scroll-reveal">
                        <img
                            src="/images/about/security-shield.png"
                            alt="Security shield with layered protection illustration representing encryption layers"
                        />
                    </div>
                    <div className="column-text scroll-reveal">
                        <span className="section-label">Security</span>
                        <h2>Security controls and current limitations</h2>
                        <p>
                            Account passwords are hashed with bcrypt. Sessions use HTTP-only cookies over HTTPS,
                            session-bound CSRF tokens and login rate limits. The browser encrypts the vault with
                            AES-256-GCM before upload; the server stores only the validated ciphertext envelope.
                        </p>
                        <p>
                            Legacy plaintext account, category and backup APIs return HTTP 410. Historical rows
                            are not migrated automatically: re-enrol and verify any authenticator you still need
                            before explicitly deleting its old record in Settings. A third-party security audit
                            has not been completed.
                        </p>
                        <div className="security-specs">
                            <div className="spec-item">
                                <strong>Password Hashing</strong>
                                <span>bcrypt (12 rounds)</span>
                            </div>
                            <div className="spec-item">
                                <strong>Session Cookie</strong>
                                <span>HTTP-only, Secure in production</span>
                            </div>
                            <div className="spec-item">
                                <strong>Vault Encryption</strong>
                                <span>AES-256-GCM</span>
                            </div>
                            <div className="spec-item">
                                <strong>Key Derivation</strong>
                                <span>PBKDF2-HMAC-SHA-256 · 600,000 iterations</span>
                            </div>
                        </div>
                    </div>
                </div>
            </section>

            <section className="open-source-section">
                <div className="two-column-layout">
                    <div className="column-text scroll-reveal">
                        <span className="section-label">Open Source</span>
                        <h2>Free and transparent</h2>
                        <p>
                            Kevlify is free software distributed under the GPL-3.0 license.
                            You can view, modify, and distribute the source code.
                        </p>
                        <p>
                            We believe security software should be open and auditable.
                            Our code is available for review by anyone.
                        </p>
                        <div className="cta-buttons">
                            <a
                                href="https://github.com/c-yogeetha/kevlify"
                                target="_blank"
                                rel="noopener noreferrer"
                                className="btn-secondary"
                            >
                                View on GitHub
                            </a>
                            <Link to="/register" className="btn-primary">
                                Get Started
                                <span className="btn-arrow">→</span>
                            </Link>
                        </div>
                    </div>
                    <div className="column-visual scroll-reveal">
                        <img
                            src="/images/about/open-source.jpg"
                            alt="Open source illustration with code brackets and community collaboration symbols"
                        />
                    </div>
                </div>
            </section>
        </article>
    );
}

export default About;