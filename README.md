# Kevlify Authenticator

An open-source **web-based** two-factor authentication (2FA) project inspired by [Stratum Auth](https://github.com/stratumauth/app). The current hosted web deployment is a demonstration only and is not approved for real OTP secrets.

![Kevlify Logo](client/public/images/logos/logo.png)

## 🎯 About This Project

Kevlify Authenticator is a **web implementation** of authenticator concepts, with a separate native mobile prototype under development. The deployed web app now uses a client-side encrypted vault; the native app remains an offline prototype awaiting signed builds and physical-device validation. The mobile project is being built as an offline-first authenticator rather than a wrapper around the current web service.

**Key Differences:**
- 🌐 **Cross-Platform**: Works on desktop, mobile, and tablets without installation
- ☁️ **Cloud persistence**: Account-based sync exists, but the current web vault stores OTP seeds in plaintext and is not approved for real secrets
- 🔐 **Account authentication**: Email/password sign-in. Google OAuth is optional and is not configured on this deployment.
- 🗄️ **Hybrid Database**: SQLite for local development, PostgreSQL for production

**Live demo:** [Kevlify Authenticator](https://kevlify-client-ydg9.onrender.com) · [Backend health](https://kevlify-backend-ydg9.onrender.com/api/health) · [Manual QA checklist](docs/MANUAL_TESTING.md)
**Security review:** [Evidence-based audit](docs/SECURITY_AUDIT_2026-12-14.md) · [Current release status](docs/SECURITY_RELEASE_STATUS.md) · [Remediation plan](docs/SECURITY_REMEDIATION_PLAN.md) · [Native mobile app](mobile/README.md)

> **Security status:** The encrypted web-vault implementation is deployed and passed live synthetic lifecycle checks. Create a new encrypted vault and re-enrol any needed authenticators from their issuing services; one old plaintext database row remains isolated until you verify and explicitly remove it in Settings. The mobile app is not yet a signed/device-validated release. See the [release status](docs/SECURITY_RELEASE_STATUS.md).

**Credit**: This project builds upon the excellent foundation and ideas from [Stratum Auth](https://github.com/stratumauth/app). We highly recommend their Android app for mobile users seeking a privacy-focused, offline-first 2FA solution.

---

## ✨ Features

### 🔐 Security & Privacy
- **Encrypted vault** - Browser-side AES-256-GCM vault encryption with a PBKDF2-wrapped random key. The server stores only the authenticated encrypted envelope.
- **Security release status** - Deployment and live Neon verification are still pending; see the release-status document before entering real OTP seeds.
- **Vault protection** - Not implemented in the current web deployment; the PIN helper is not an active or cryptographic vault lock.
- **Role-Based Access Control** - Admin and user roles with different permissions
- **Session controls** - HTTP-only cookies, session rotation, session-bound CSRF tokens, login throttling, and PostgreSQL TLS verification are deployed and live-tested.

### 🎨 User Experience
- **Email/password authentication** - Account registration and sign-in with bcrypt password hashing. Google OAuth is optional and currently not configured on the live deployment.
- **📱 QR Code Scanning** - Add accounts by scanning QR codes with your camera
- **🎨 Theme System** - Choose between Light, Dark, or System Default themes
- **🏷️ 300+ Service Icons** - Automatic brand icon matching for popular services
- **📂 Categories** - Organize accounts into custom categories
- **🔍 Advanced Search** - Find accounts quickly with real-time search
- **✨ Smooth Animations** - Scroll-reveal animations throughout the app
- **📱 Responsive Design** - Works perfectly on desktop, tablet, and mobile

### 🛠️ Management & Compatibility
- **OTP compatibility** - Web account cards currently generate TOTP; HOTP and Steam generation are not implemented in the current account-card path.
- **Import/Export** - Backup and restore your authenticators
- **Account management** - Add, edit selected metadata, delete, and categorize accounts; secret editing and reordering are not exposed in the current UI.
- **Cloud persistence** - Account-based persistence exists, but the current server stores OTP seeds in plaintext. Do not use it for real account secrets.
- **Native mobile prototype** - A separate offline-only Expo app is under development; it is not yet a signed or device-validated release.

---

## 🚀 Tech Stack

| Component | Technology |
|-----------|------------|
| Frontend | React 18 + Vite |
| Backend | Express.js + Node.js |
| Database (Dev) | SQLite (sql.js) |
| Database (Prod) | PostgreSQL |
| Authentication | Express sessions + bcryptjs (email/password); optional Google OAuth not configured |
| OTP Generation | otpauth |
| QR Scanning | html5-qrcode |
| Backup encryption | Web Crypto API (AES-GCM + PBKDF2 for `.authpro` exports) |
| Testing | Playwright |
| Deployment | Render (Blueprint) |

---

## 📦 Quick Start

### Prerequisites
- Node.js 18+ and npm
- Git

### Installation

```bash
# Clone the repository
git clone https://github.com/c-yogeetha/kevlify.git
cd kevlify

# Install all dependencies (client + server)
npm run install:all

# Set up environment variables
cp server/.env.example server/.env
cp client/.env.example client/.env
# Edit .env files with your configuration

# Start development servers
npm run dev
```

The local frontend is available at `http://localhost:5173`. The deployed frontend is [https://kevlify-client-ydg9.onrender.com](https://kevlify-client-ydg9.onrender.com).

For detailed setup instructions, see [docs/SETUP.md](docs/SETUP.md).

---

## 📁 Project Structure

```
kevlify-authenticator/
├── client/                 # React frontend (Vite)
│   ├── src/
│   │   ├── components/     # UI components (Header, Footer, Modal, etc.)
│   │   ├── pages/          # Page components (Home, Login, Authenticator, etc.)
│   │   ├── context/        # React contexts (AuthContext, PinLockContext)
│   │   ├── services/       # API client
│   │   ├── utils/          # Encryption, icon utilities
│   │   └── styles/         # CSS files
│   └── public/
│       └── images/
│           ├── icons/      # 300+ service brand icons
│           └── logos/      # Kevlify logos
├── server/                 # Express backend
│   ├── routes/             # API routes (auth, accounts, categories, backup, admin)
│   ├── middleware/         # Auth middleware with role support
│   └── db/                 # Database layer (SQLite/PostgreSQL)
├── tests/                  # Playwright E2E tests
├── docs/                   # Documentation
│   ├── deployment/         # Deployment guides
│   ├── architecture.md     # System architecture
│   ├── api.md              # API documentation
│   ├── security.md         # Security details
│   └── SETUP.md            # Setup guide
└── render.yaml             # Render Blueprint config
```

---

## 🌐 Pages

| Page | Route | Description |
|------|-------|-------------|
| Home | `/` | Landing page with features |
| About | `/about` | About Kevlify, features, security info |
| Contact | `/contact` | Team information and values |
| Login | `/login` | Email/password login (Google sign-in is not configured on the live deployment) |
| Register | `/register` | User registration |
| Authenticator | `/app` | Main 2FA dashboard (protected) |
| Settings | `/settings` | User settings, backup/restore (protected) |

---

## 🧪 Testing

**Manual testing:** Follow the [Manual QA Checklist](docs/MANUAL_TESTING.md). It includes the live URL, test cases, expected results, and known unsupported features. Use dummy OTP data only.

```bash
# Install Playwright browsers
npx playwright install

# Run all E2E tests
npm run test:e2e

# Run tests with UI
npm run test:e2e:ui

# Run specific test file
npm run test:e2e -- tests/auth.spec.js
```

---

## 🚀 Deployment

Kevlify is designed for easy deployment to [Render](https://render.com) using our Blueprint configuration.

### Quick Deploy

1. Push your code to GitHub
2. Connect repository to Render
3. Render will auto-create both services (backend + frontend)
4. Configure environment variables
5. Deploy!

For detailed deployment instructions, see:
- **[Deployment Documentation](docs/deployment/)** - Complete deployment guides
- **[Render Blueprint Guide](docs/deployment/render-blueprint.md)** - Step-by-step Blueprint deployment
- **[Google OAuth Setup](docs/deployment/auth-setup.md)** - Configure Google Sign-In
- **[Post-Deployment Guide](docs/deployment/post-deploy.md)** - Testing and maintenance

---

## 🔒 Security

Kevlify implements multiple layers of security:

- **Password Hashing**: bcryptjs with 12 rounds
- **Session Management**: Secure, HTTP-only, SameSite=None cookies
- **Encrypted Backups**: `.authpro` exports use AES-256-GCM with PBKDF2 key derivation (100,000 iterations)
- **Live OTP storage**: New web-vault secrets are encrypted client-side before upload. Pre-existing legacy data is isolated in the old table and must be re-enrolled and explicitly removed by the account owner.
- **Role-Based Access Control**: Admin and user roles
- **CORS Protection**: Configured for cross-origin security
- **Helmet.js**: Security headers for Express

For detailed security information, see [docs/security.md](docs/security.md).

---

## 🎨 Design Philosophy

The UI is inspired by modern web design principles:
- Clean, minimalist interface
- Smooth scroll-reveal animations
- Responsive grid layouts
- Blue accent color palette (#3b82f6)
- Dark mode support

---

## 📚 Documentation

- **[Setup Guide](docs/SETUP.md)** - Installation and configuration
- **[Deployment Guides](docs/deployment/)** - Deploy to production
- **[API Documentation](docs/api.md)** - REST API reference
- **[Architecture](docs/architecture.md)** - System design
- **[Security](docs/security.md)** - Security implementation details

---

## 👥 Authors

- **C Yogeetha** - Developer

Maintained by C Yogeetha.

---

## 🙏 Acknowledgments

This project is inspired by and builds upon the excellent work of:
- **[Stratum Auth](https://github.com/stratumauth/app)** - The original Android 2FA client that inspired this web implementation
- The open-source community for various libraries and tools

---

## 📄 License

GPL-3.0 - See [LICENSE](LICENSE) for details.

This program is free software: you can redistribute it and/or modify it under the terms of the GNU General Public License as published by the Free Software Foundation, either version 3 of the License, or (at your option) any later version.

---

## 🤝 Contributing

Contributions are welcome! Please:
1. Fork the repository
2. Create a feature branch (`git checkout -b feature/amazing-feature`)
3. Commit your changes (`git commit -m 'Add amazing feature'`)
4. Push to the branch (`git push origin feature/amazing-feature`)
5. Open a Pull Request

---

## 🔗 Links

- **Live Demo**: [Kevlify Authenticator](https://kevlify-client-ydg9.onrender.com)
- **GitHub**: [c-yogeetha/kevlify](https://github.com/c-yogeetha/kevlify)
- **Stratum Auth** (Inspiration): [stratumauth/app](https://github.com/stratumauth/app)

