import React, { useMemo, useState, lazy, Suspense } from 'react';
import * as OTPAuth from 'otpauth';
import AccountBox from '../components/AccountBox';
import Modal from '../components/Modal';
import Spinner from '../components/Spinner';
import ErrorBoundary from '../components/ErrorBoundary';
import AddAccountForm from '../components/AddAccountForm';
import EditAccountForm from '../components/EditAccountForm';
import AddCategoryForm from '../components/AddCategoryForm';
import { useVault } from '../context/VaultContext';

const QRScanner = lazy(() => import('../components/QRScanner'));

function createId() {
    if (!globalThis.crypto?.randomUUID) {
        throw new Error('Secure random ID generation is unavailable in this browser.');
    }
    return globalThis.crypto.randomUUID();
}

function VaultGate({ mode, onCreate, onUnlock, error }) {
    const [passphrase, setPassphrase] = useState('');
    const [confirmPassphrase, setConfirmPassphrase] = useState('');
    const [busy, setBusy] = useState(false);
    const [formError, setFormError] = useState('');
    const creating = mode === 'setup';

    async function handleSubmit(event) {
        event.preventDefault();
        setFormError('');
        if (creating && passphrase !== confirmPassphrase) {
            setFormError('Vault passphrases do not match.');
            return;
        }
        setBusy(true);
        try {
            if (creating) await onCreate(passphrase);
            else await onUnlock(passphrase);
        } catch (err) {
            setFormError(err.message || 'Could not unlock the encrypted vault.');
        } finally {
            setBusy(false);
            setPassphrase('');
            setConfirmPassphrase('');
        }
    }

    return (
        <section className="page vault-gate">
            <div className="settings-card vault-gate-card">
                <div className="vault-lock-icon" aria-hidden="true">🔐</div>
                <h1>{creating ? 'Create your encrypted vault' : 'Unlock your encrypted vault'}</h1>
                <p>
                    {creating
                        ? 'Your browser will generate a random vault key and encrypt your authenticators before anything is sent to the server. The server receives ciphertext only.'
                        : 'Enter your vault passphrase. Your browser will decrypt the vault locally; the passphrase and decrypted OTP secrets are never sent to the server.'}
                </p>
                {creating && (
                    <div className="backup-warning">
                        <strong>Keep this passphrase safe.</strong>
                        <p>If you lose it and do not have an encrypted backup, the vault cannot be recovered. This is different from your Kevlify login password.</p>
                    </div>
                )}
                {(error || formError) && <div className="error-message" role="alert">{formError || error}</div>}
                <form onSubmit={handleSubmit} className="vault-gate-form">
                    <label htmlFor="vault-passphrase">Vault passphrase</label>
                    <input
                        id="vault-passphrase"
                        type="password"
                        autoComplete="off"
                        value={passphrase}
                        onChange={(event) => setPassphrase(event.target.value)}
                        minLength={creating ? 14 : 1}
                        required
                    />
                    {creating && (
                        <>
                            <label htmlFor="vault-passphrase-confirm">Confirm vault passphrase</label>
                            <input
                                id="vault-passphrase-confirm"
                                type="password"
                                autoComplete="off"
                                value={confirmPassphrase}
                                onChange={(event) => setConfirmPassphrase(event.target.value)}
                                minLength={14}
                                required
                            />
                        </>
                    )}
                    <button className="std-btn primary full-width" type="submit" disabled={busy || !passphrase}>
                        {busy ? 'Processing locally…' : creating ? 'Create encrypted vault' : 'Unlock vault'}
                    </button>
                </form>
                <p className="field-hint">Use a unique passphrase of at least 14 characters. Do not reuse your website login password.</p>
            </div>
        </section>
    );
}

function Authenticator() {
    const {
        status,
        accounts,
        categories,
        error: vaultError,
        createVault,
        unlockVault,
        saveVault,
        lock,
    } = useVault();

    const [error, setError] = useState('');
    const [notice, setNotice] = useState('');
    const [searchQuery, setSearchQuery] = useState('');
    const [selectedCategory, setSelectedCategory] = useState(null);
    const [isAddModalOpen, setIsAddModalOpen] = useState(false);
    const [isQRModalOpen, setIsQRModalOpen] = useState(false);
    const [isAddCategoryModalOpen, setIsAddCategoryModalOpen] = useState(false);
    const [editingAccount, setEditingAccount] = useState(null);

    async function handleAddAccount(accountData) {
        setError('');
        const secret = String(accountData.secret || '').replace(/[=\s-]/g, '').toUpperCase();
        if (Number(accountData.type) !== 2) {
            throw new Error('Only TOTP is enabled in this encrypted-vault release. HOTP and Steam are not supported.');
        }
        if (!accountData.issuer?.trim() || !secret) {
            throw new Error('Service name and Base32 secret are required.');
        }

        try {
            OTPAuth.Secret.fromBase32(secret);
        } catch {
            throw new Error('The secret is not a valid Base32 OTP key.');
        }

        const nextAccount = {
            id: createId(),
            type: 2,
            issuer: accountData.issuer.trim(),
            username: (accountData.username || '').trim(),
            secret,
            algorithm: Number(accountData.algorithm) || 0,
            digits: Number(accountData.digits) || 6,
            period: Math.min(120, Math.max(10, Number(accountData.period) || 30)),
            counter: 0,
            icon: null,
            category_id: accountData.category_id || null,
            ranking: accounts.length,
            created_at: new Date().toISOString(),
        };

        await saveVault({
            accounts: [...accounts, nextAccount],
            categories,
        });
        setIsAddModalOpen(false);
        setNotice('Authenticator encrypted and saved.');
    }

    async function handleUpdateAccount(id, updates) {
        const nextAccounts = accounts.map((account) => account.id === id ? {
            ...account,
            issuer: updates.issuer.trim(),
            username: (updates.username || '').trim(),
            category_id: updates.category_id || null,
        } : account);

        await saveVault({ accounts: nextAccounts, categories });
        setEditingAccount(null);
        setNotice('Account changes encrypted and saved.');
    }

    async function handleDeleteAccount(id) {
        try {
            const nextAccounts = accounts.filter((account) => account.id !== id);
            await saveVault({ accounts: nextAccounts, categories });
            setNotice('Authenticator removed from the encrypted vault.');
        } catch (err) {
            setError(err.message || 'Failed to delete account');
        }
    }

    async function handleAddCategory(categoryData) {
        const name = categoryData.name.trim();
        if (!name) throw new Error('Category name is required.');
        if (categories.some((category) => category.name.toLowerCase() === name.toLowerCase())) {
            throw new Error('A category with this name already exists.');
        }
        const nextCategories = [...categories, {
            id: createId(),
            name,
            ranking: categories.length,
        }];
        await saveVault({ accounts, categories: nextCategories });
        setIsAddCategoryModalOpen(false);
        setNotice('Category encrypted and saved.');
    }

    function handleQRScan(data) {
        setIsQRModalOpen(false);
        let parsedUrl;
        try {
            parsedUrl = new URL(data);
            if (parsedUrl.protocol !== 'otpauth:' || parsedUrl.hostname.toLowerCase() !== 'totp') {
                throw new Error('Only standard TOTP QR codes are supported. HOTP and Steam QR codes are rejected.');
            }
            const label = decodeURIComponent(parsedUrl.pathname.replace(/^\//, ''));
            const separator = label.indexOf(':');
            const labelIssuer = separator >= 0 ? label.slice(0, separator) : label;
            const username = separator >= 0 ? label.slice(separator + 1) : '';
            const secret = (parsedUrl.searchParams.get('secret') || '').replace(/[=\s-]/g, '').toUpperCase();
            if (!secret) throw new Error('The QR code does not contain an OTP secret.');
            OTPAuth.Secret.fromBase32(secret);

            const algorithmName = (parsedUrl.searchParams.get('algorithm') || 'SHA1').toUpperCase();
            const algorithm = { SHA1: 0, SHA256: 1, SHA512: 2 }[algorithmName];
            if (algorithm === undefined) throw new Error('The QR code uses an unsupported hash algorithm.');
            const digits = Number(parsedUrl.searchParams.get('digits') || 6);
            const period = Number(parsedUrl.searchParams.get('period') || 30);
            if (![6, 7, 8].includes(digits) || !Number.isInteger(period) || period < 10 || period > 120) {
                throw new Error('The QR code has unsupported TOTP parameters.');
            }

            const account = {
                issuer: parsedUrl.searchParams.get('issuer') || labelIssuer,
                username,
                secret,
                type: 2,
                algorithm,
                digits,
                period,
                category_id: null,
            };
            if (!account.issuer.trim()) throw new Error('The QR code is missing a service name.');
            handleAddAccount(account).catch((err) => setError(err.message || 'Could not save QR account.'));
        } catch (err) {
            setError(err.message || 'This QR code could not be imported.');
        }
    }

    const filteredAccounts = useMemo(() => accounts.filter((account) => {
        const query = searchQuery.toLowerCase();
        const matchesSearch = !query ||
            account.issuer.toLowerCase().includes(query) ||
            (account.username && account.username.toLowerCase().includes(query));
        const matchesCategory = !selectedCategory || account.category_id === selectedCategory;
        return matchesSearch && matchesCategory;
    }), [accounts, searchQuery, selectedCategory]);

    if (status === 'loading') return <Spinner message="Loading encrypted vault…" />;
    if (status === 'setup' || status === 'locked') {
        return <VaultGate mode={status} onCreate={createVault} onUnlock={unlockVault} error={vaultError} />;
    }
    if (status === 'error') {
        return (
            <section className="page">
                <div className="error-message" role="alert">{vaultError || 'Could not load the encrypted vault.'}</div>
                <p>Refresh the page to retry loading encrypted vault metadata. No OTP secrets were loaded from the server.</p>
            </section>
        );
    }
    if (status !== 'unlocked') return null;

    return (
        <article className="page authenticator-page">
            <header className="authenticator-header">
                <div>
                    <h1>Your Accounts</h1>
                    <p className="vault-status-label">🔒 Unlocked locally · encrypted before cloud sync · auto-locks after 5 minutes idle</p>
                </div>
                <div className="authenticator-actions">
                    <input
                        type="search"
                        placeholder="Search accounts..."
                        value={searchQuery}
                        onChange={(event) => setSearchQuery(event.target.value)}
                        className="search-input"
                        aria-label="Search accounts"
                    />
                    <button className="std-btn primary" onClick={() => setIsAddModalOpen(true)} aria-label="Add new account">
                        + Add Account
                    </button>
                    <button className="std-btn outline" onClick={() => setIsQRModalOpen(true)} aria-label="Scan QR code">
                        📷 Scan QR
                    </button>
                    <button className="std-btn outline" onClick={lock} aria-label="Lock encrypted vault">
                        Lock Vault
                    </button>
                </div>
            </header>

            {error && <div className="error-message" role="alert">{error}</div>}
            {notice && <div className="success-message" role="status">{notice}</div>}

            <div className="authenticator-layout">
                <aside className="category-sidebar" aria-label="Categories">
                    <h2>
                        Categories
                        <button className="btn-icon-small" onClick={() => setIsAddCategoryModalOpen(true)} aria-label="Add Category" title="Add Category">
                            +
                        </button>
                    </h2>
                    <ul>
                        <li>
                            <button className={!selectedCategory ? 'active' : ''} onClick={() => setSelectedCategory(null)}>
                                All ({accounts.length})
                            </button>
                        </li>
                        {categories.map((category) => (
                            <li key={category.id}>
                                <button className={selectedCategory === category.id ? 'active' : ''} onClick={() => setSelectedCategory(category.id)}>
                                    {category.name} ({accounts.filter((account) => account.category_id === category.id).length})
                                </button>
                            </li>
                        ))}
                    </ul>
                </aside>

                <main className="accounts-grid">
                    {filteredAccounts.length === 0 ? (
                        <div className="empty-state">
                            <p>No accounts found</p>
                            <button className="std-btn primary" onClick={() => setIsAddModalOpen(true)}>
                                Add your first account
                            </button>
                        </div>
                    ) : filteredAccounts.map((account) => (
                        <AccountBox
                            key={account.id}
                            account={account}
                            onDelete={handleDeleteAccount}
                            onEdit={setEditingAccount}
                        />
                    ))}
                </main>
            </div>

            <Modal isOpen={isAddModalOpen} onClose={() => setIsAddModalOpen(false)} title="Add Account">
                <AddAccountForm onSubmit={handleAddAccount} categories={categories} />
            </Modal>

            <Modal isOpen={isAddCategoryModalOpen} onClose={() => setIsAddCategoryModalOpen(false)} title="Add Category">
                <AddCategoryForm onSubmit={handleAddCategory} />
            </Modal>

            {editingAccount && (
                <Modal isOpen onClose={() => setEditingAccount(null)} title="Edit Account">
                    <EditAccountForm account={editingAccount} categories={categories} onSubmit={handleUpdateAccount} />
                </Modal>
            )}

            {isQRModalOpen && (
                <Modal isOpen onClose={() => setIsQRModalOpen(false)} title="Scan QR Code">
                    <ErrorBoundary>
                        <Suspense fallback={<Spinner message="Loading scanner..." />}>
                            <QRScanner key="qr-scanner" onScan={handleQRScan} onClose={() => setIsQRModalOpen(false)} />
                        </Suspense>
                    </ErrorBoundary>
                </Modal>
            )}
        </article>
    );
}

export default Authenticator;
