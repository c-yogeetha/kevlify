# Architecture

This document describes the architecture of the Kevlify Authenticator application.

## Overview

Kevlify is a full-stack web application with:
- **Frontend**: React 18 + Vite SPA with Antigravity-inspired design
- **Backend**: Express.js REST API
- **Database**: SQLite (sql.js - pure JavaScript, no native dependencies)

## System Diagram

```
┌─────────────────────────────────────────────────────────────┐
│                        Client Browser                        │
├─────────────────────────────────────────────────────────────┤
│  React App (Vite)                                            │
│  ├── Pages                                                   │
│  │   ├── Landing (Home, About, Contact)                     │
│  │   ├── Auth (Login, Register)                             │
│  │   └── Protected (Authenticator, Settings)                │
│  ├── Components (Header, Modal, AccountBox, etc.)           │
│  ├── Context (AuthContext)                                   │
│  └── Utils                                                   │
│      ├── Encryption (Web Crypto API)                        │
│      └── Icons (300+ service brand icons)                   │
└─────────────────────┬───────────────────────────────────────┘
                      │ HTTP/HTTPS
                      │ (Sessions with cookies)
                      ▼
┌─────────────────────────────────────────────────────────────┐
│                     Express.js Backend                       │
├─────────────────────────────────────────────────────────────┤
│  Middleware                                                  │
│  ├── auth.js (requireAuth, requireRole)                     │
│  ├── express-session (session management)                   │
│  └── helmet, cors, morgan                                   │
├─────────────────────────────────────────────────────────────┤
│  Routes                                                      │
│  ├── /api/auth (register, login, logout, me)                │
│  ├── /api/accounts (CRUD)                                   │
│  ├── /api/categories (CRUD)                                 │
│  ├── /api/backup (export, import)                           │
│  └── /api/admin (user management - admin only)              │
└─────────────────────┬───────────────────────────────────────┘
                      │
                      ▼
┌─────────────────────────────────────────────────────────────┐
│         SQLite (local development) / PostgreSQL (production) │
├─────────────────────────────────────────────────────────────┤
│  Tables                                                      │
│  ├── users (id, email, password_hash, role, created_at)     │
│  ├── accounts (id, user_id, issuer, secret_encrypted, ...)  │
│  └── categories (id, user_id, name, ranking, created_at)    │
└─────────────────────────────────────────────────────────────┘
```

## Data Flow

### Authentication Flow

```
1. User enters email/password
2. Frontend sends POST /api/auth/login
3. Backend validates credentials with bcryptjs
4. Backend creates session, stores userId/role in session
5. Frontend receives user data, updates AuthContext
6. Subsequent requests include an HTTP-only session cookie (SameSite=None in production)
7. Protected routes check auth status via AuthContext
```

### OTP Generation Flow

```
1. User views Authenticator page
2. Frontend fetches accounts from /api/accounts
3. For each account:
   a. Frontend uses secret_encrypted directly (stored as-is for now)
   b. Frontend generates TOTP code using otpauth library
   c. Code refreshes every second, countdown shows remaining time
4. User clicks account to copy code to clipboard
5. Dynamic icon loaded from /images/icons/{issuer}.png
```

### Icon Loading Flow

```
1. Account issuer name is normalized (lowercase, no spaces)
2. Frontend tries to load /images/icons/{normalized}.png
3. If icon exists (300+ available), it displays
4. If icon fails to load, falls back to Kevlify logo
```

### Live OTP Secret Storage (Current Implementation)

```
1. User enters a Base32 OTP seed in the browser
2. The frontend sends the seed to the authenticated Express API
3. The API stores it in accounts.secret_encrypted in PostgreSQL
4. The authenticated accounts endpoint returns the stored field
5. The browser uses the seed to generate TOTP/HOTP codes
```

The `secret_encrypted` column name is historical: the current account API does not encrypt this value. Client-side encryption of live OTP seeds, a vault unlock flow, and an existing-record migration are future work. The hosted deployment must only be used with dummy data until those controls are implemented and tested.

The separate `.authpro` backup export is encrypted client-side with PBKDF2 and AES-GCM. This protects exported backup files, not live database records.

## Security Layers

1. **Transport**: HTTPS (required in production)
2. **Authentication**: Session-based with secure cookies (SameSite: lax)
3. **Authorization**: Role-based (admin/user) via middleware
4. **Password Storage**: bcryptjs (12 rounds)
5. **Secret Storage**: Live OTP seeds are currently stored in the database without application-level encryption; demo data only
6. **Headers**: Helmet.js for security headers
7. **Input Validation**: express-validator on all inputs

## File Organization

### Frontend (`client/src/`)
- `pages/` - Route components (7 pages)
  - `Home.jsx` - Landing page (redirects if logged in)
  - `About.jsx` - Features and security info
  - `Contact.jsx` - Team information
  - `Login.jsx`, `Register.jsx` - Authentication
  - `Authenticator.jsx` - Main 2FA dashboard
  - `Settings.jsx` - User settings, backup/restore
- `components/` - Reusable UI components
  - `Header.jsx`, `Footer.jsx` - Layout
  - `Modal.jsx`, `Spinner.jsx` - UI utilities
  - `AccountBox.jsx` - OTP display card
  - `AddAccountForm.jsx`, `QRScanner.jsx` - Account adding
  - `ErrorBoundary.jsx` - Error handling
- `context/` - React contexts
  - `AuthContext.jsx` - Global auth state
- `services/` - API client
  - `api.js` - Fetch wrapper with credentials
- `utils/` - Utilities
  - `encryption.js` - Web Crypto API helpers
  - `icons.js` - Dynamic icon loading
- `styles/` - CSS files
  - `variables.css` - CSS custom properties
  - `main.css` - Global styles, animations
  - `components.css` - Component styles
  - `pages.css` - Page-specific styles
  - `landing.css` - Landing page styles

### Backend (`server/`)
- `server.js` - Express app setup
- `routes/` - API route handlers
  - `auth.js` - Authentication endpoints
  - `accounts.js` - Account CRUD
  - `categories.js` - Category CRUD
  - `backup.js` - Export/import
  - `admin.js` - Admin-only endpoints
- `middleware/` - Middleware functions
  - `auth.js` - requireAuth, requireRole
- `db/` - Database
  - `database.js` - sql.js initialization

### Assets (`client/public/`)
- `images/icons/` - 300+ service brand icons (PNG)
- `images/logos/` - Kevlify logos

## Design System

### Colors (CSS Variables)
- `--color-primary`: #3b82f6 (Blue)
- `--color-bg-dark`: #0a0e1a
- `--color-bg-card`: #111827
- `--color-text-primary`: #ffffff
- `--color-text-accent`: #60a5fa

### Animations
- Scroll-reveal: Elements fade in as they enter viewport
- Hover effects: Cards lift and glow on hover
- Transitions: 0.15s-0.4s ease timing
