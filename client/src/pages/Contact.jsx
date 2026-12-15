import React, { useEffect, useRef } from 'react';

function Contact() {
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
                    <span className="section-label">Developer</span>
                    <h1>Meet the developer</h1>
                    <p>
                        We do not try to be perfect. We try to get better. We work in our own space,
                        learn what we can, and create things we are proud of.
                    </p>
                </div>
            </section>

            <section className="team-section-modern">
                <div className="team-member-card reverse scroll-reveal">
                    <div className="member-photo-wrapper">
                        <img
                            src="/images/team/yogeetha.jpg"
                            alt="C Yogeetha - Co-creator of Kevlify and fitness enthusiast"
                            className="member-photo"
                        />
                    </div>
                    <div className="member-details">
                        <h2>C Yogeetha</h2>
                        <p className="member-title">Developer</p>
                        <p className="member-bio">
                            I stay lowkey | I workout | I travel when I can | I learn quietly | I am still improving
                        </p>
                        <div className="member-links">
                            <a href="mailto:1at24cs045@atria.edu" className="link-item">
                                <svg className="link-icon" viewBox="0 0 24 24" fill="none" stroke="currentColor" strokeWidth="2" aria-hidden="true">
                                    <rect x="3" y="5" width="18" height="14" rx="2" />
                                    <path d="m3 7 9 6 9-6" />
                                </svg>
                                <span>1at24cs045@atria.edu</span>
                            </a>
                            <a
                                href="https://www.instagram.com/yogee._.tha/"
                                target="_blank"
                                rel="noreferrer"
                                className="link-item"
                            >
                                <img
                                    src="/images/icons/instagram.png"
                                    alt="Instagram icon - camera symbol for Instagram profile"
                                    className="link-icon"
                                />
                                <span>@yogee._.tha</span>
                            </a>
                        </div>
                    </div>
                </div>
            </section>

            <section className="values-section">
                <div className="section-header scroll-reveal">
                    <span className="section-label">Our Values</span>
                    <h2>What drives us</h2>
                </div>

                <div className="values-grid">
                    <div className="value-card scroll-reveal">
                        <div className="value-number">01</div>
                        <h3>Privacy First</h3>
                        <p>Your data belongs to you. We build tools that respect your privacy by design.</p>
                    </div>

                    <div className="value-card scroll-reveal">
                        <div className="value-number">02</div>
                        <h3>Open Source</h3>
                        <p>Transparency builds trust. Our code is open for anyone to review and contribute.</p>
                    </div>

                    <div className="value-card scroll-reveal">
                        <div className="value-number">03</div>
                        <h3>Continuous Learning</h3>
                        <p>We're students first. Every project is an opportunity to learn and grow.</p>
                    </div>
                </div>
            </section>

       </article>
    );
}

export default Contact;