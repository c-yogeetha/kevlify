import React, { useState, useEffect, useRef } from 'react';
import { Link, useLocation, useNavigate } from 'react-router-dom';
import { useAuth } from '../context/AuthContext';

function Header() {
    const { user, logout } = useAuth();
    const navigate = useNavigate();
    const location = useLocation();
    const logoutCompletionRef = useRef(null);
    const [isMenuOpen, setIsMenuOpen] = useState(false);
    const [isProfileOpen, setIsProfileOpen] = useState(false);
    const profileRef = useRef(null);

    useEffect(() => {
        if (location.pathname === '/' && logoutCompletionRef.current) {
            const completeLogout = logoutCompletionRef.current;
            logoutCompletionRef.current = null;
            completeLogout();
        }
    }, [location.pathname]);

    useEffect(() => {
        function handleClickOutside(event) {
            if (profileRef.current && !profileRef.current.contains(event.target)) {
                setIsProfileOpen(false);
            }
        }

        if (isProfileOpen) {
            document.addEventListener('mousedown', handleClickOutside);
        }

        return () => {
            document.removeEventListener('mousedown', handleClickOutside);
        };
    }, [isProfileOpen]);

    function closeNavigation() {
        setIsMenuOpen(false);
        setIsProfileOpen(false);
    }

    async function handleLogout() {
        closeNavigation();
        try {
            const completeLogout = await logout();
            if (location.pathname === '/') {
                completeLogout();
                return;
            }
            logoutCompletionRef.current = completeLogout;
            navigate('/', { replace: true });
        } catch {
            // Keep the current session UI intact when the server rejects logout.
        }
    }

    return (
        <header role="banner">
            <div className="headerLeft">
                <Link to="/" aria-label="Go to homepage">
                    <img src="/images/logos/logo_small.png" alt="Kevlify Logo" />
                </Link>
                <span id="heading">Kevlify</span>
            </div>

            <button
                className="mobile-menu-btn"
                onClick={() => setIsMenuOpen(!isMenuOpen)}
                aria-label="Toggle navigation menu"
                aria-expanded={isMenuOpen}
            >
                <span className="hamburger"></span>
            </button>

            <nav className={`headerNav ${isMenuOpen ? 'open' : ''}`} role="navigation" aria-label="Main navigation">
                <ul className="headerRight">
                    <li><Link to="/" onClick={closeNavigation}>Home</Link></li>
                    <li><Link to="/about" onClick={closeNavigation}>About</Link></li>
                    <li><Link to="/contact" onClick={closeNavigation}>Contact</Link></li>
                    {user ? (
                        <>
                            <li><Link to="/app" onClick={closeNavigation}>Authenticator</Link></li>
                            <li className="profile-menu" ref={profileRef}>
                                <button
                                    className="profile-btn"
                                    onClick={() => setIsProfileOpen(!isProfileOpen)}
                                    aria-label="User menu"
                                    aria-expanded={isProfileOpen}
                                >
                                    {user.email?.[0]?.toUpperCase() || 'U'}
                                </button>
                                {isProfileOpen && (
                                    <div className="popup_menu profile-dropdown" role="menu">
                                        <ul>
                                            <li role="menuitem">
                                                <Link to="/settings" onClick={closeNavigation}>Settings</Link>
                                            </li>
                                            <li role="menuitem" onClick={handleLogout}>Logout</li>
                                        </ul>
                                    </div>
                                )}
                            </li>
                        </>
                    ) : (
                        <>
                            <li><Link to="/login" className="std-btn" onClick={closeNavigation}>Login</Link></li>
                            <li><Link to="/register" className="std-btn primary" onClick={closeNavigation}>Register</Link></li>
                        </>
                    )}
                </ul>
            </nav>
        </header>
    );
}

export default Header;