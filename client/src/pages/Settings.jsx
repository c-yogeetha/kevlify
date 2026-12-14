import React, { useState } from 'react';
import { useAuth } from '../context/AuthContext';
import { useTheme } from '../context/ThemeContext';
import { useVault } from '../context/VaultContext';
import Spinner from '../components/Spinner';
import BackupPasswordModal from '../components/BackupPasswordModal';
import { downloadEncryptedVault, readEncryptedVaultFile } from '../utils/vaultCrypto';

function Settings() {
    const { user } = useAuth();
    const { theme, setTheme } = useTheme();
    const { envelope, status, importVault, legacyStatus, deleteLegacyRecords } = useVault();
    const [loading, setLoading] = useState(false);
    const [message, setMessage] = useState('');
    const [error, setError] = useState('');
    const [showImportModal, setShowImportModal] = useState(false);
    const [pendingImportEnvelope, setPendingImportEnvelope] = useState(null);
    const [legacyCleanupLoading, setLegacyCleanupLoading] = useState(false);

    function handleExportEncrypted() {
        setError('');
        setMessage('');
        try {
            if (!envelope) throw new Error('Create your encrypted vault before exporting a backup.');
            downloadEncryptedVault(envelope);
            setMessage('Encrypted vault backup downloaded. It can only be opened with your vault passphrase.');
        } catch (err) {
            setError(err.message || 'Encrypted backup export failed.');
        }
    }

    async function handleImportFile(event) {
        const file = event.target.files?.[0];
        if (!file) return;
        setError('');
        setMessage('');

        try {
            const importedEnvelope = await readEncryptedVaultFile(file);
            setPendingImportEnvelope(importedEnvelope);
            setShowImportModal(true);
        } catch (err) {
            setError(err.message || 'This encrypted backup could not be read.');
        } finally {
            event.target.value = '';
        }
    }

    async function handleDeleteLegacyRecords() {
        const count = legacyStatus.legacyAccountCount;
        if (!count) return;
        const phrase = window.prompt(
            `This permanently deletes ${count} legacy plaintext authenticator record(s) from the server. Only do this after you have re-added every account you still need into the encrypted vault. Type DELETE LEGACY to continue.`
        );
        if (phrase !== 'DELETE LEGACY') return;

        setLegacyCleanupLoading(true);
        setError('');
        setMessage('');
        try {
            const result = await deleteLegacyRecords();
            setMessage(`Removed ${result.deletedLegacyAccounts} legacy account record(s) and ${result.deletedLegacyCategories} legacy categor(ies) from the plaintext tables.`);
        } catch (err) {
            setError(err.message || 'Legacy data cleanup failed.');
        } finally {
            setLegacyCleanupLoading(false);
        }
    }

    async function handleImportEncrypted(passphrase) {
        if (!pendingImportEnvelope) return;
        if (!window.confirm('Replace the encrypted vault currently associated with this account? This cannot be undone. Export a backup first if you need to preserve it.')) {
            return;
        }

        setLoading(true);
        setError('');
        try {
            await importVault(pendingImportEnvelope, passphrase);
            setMessage('Encrypted vault restored and unlocked successfully.');
            setShowImportModal(false);
            setPendingImportEnvelope(null);
        } catch (err) {
            setError(err.message || 'Encrypted vault import failed.');
            throw err;
        } finally {
            setLoading(false);
        }
    }

    return (
        <article className="page settings-page">
            <h1>Settings</h1>

            {loading && <Spinner message="Processing encrypted backup..." />}
            {message && <div className="success-message" role="status">{message}</div>}
            {error && <div className="error-message" role="alert">{error}</div>}

            <section className="settings-section" aria-labelledby="account-heading">
                <h2 id="account-heading">Account</h2>
                <div className="settings-card">
                    <div className="setting-row">
                        <label>Email</label>
                        <span>{user?.email}</span>
                    </div>
                    <div className="setting-row">
                        <label>Role</label>
                        <span className="badge">{user?.role}</span>
                    </div>
                    <div className="setting-row">
                        <label>Vault status</label>
                        <span className="badge">{status === 'unlocked' ? 'Unlocked locally' : status}</span>
                    </div>
                </div>
            </section>

            <section className="settings-section" aria-labelledby="appearance-heading">
                <h2 id="appearance-heading">Appearance</h2>
                <div className="settings-card">
                    <div className="setting-row">
                        <div>
                            <strong>Theme</strong>
                            <p>Choose your preferred color scheme</p>
                        </div>
                        <div className="theme-selector">
                            {['light', 'dark', 'system'].map((value) => (
                                <button
                                    key={value}
                                    className={`theme-btn ${theme === value ? 'active' : ''}`}
                                    onClick={() => setTheme(value)}
                                    aria-pressed={theme === value}
                                >
                                    {value[0].toUpperCase() + value.slice(1)}
                                </button>
                            ))}
                        </div>
                    </div>
                </div>
            </section>

            <section className="settings-section" aria-labelledby="backup-heading">
                <h2 id="backup-heading">Encrypted vault backup</h2>
                <div className="settings-card">
                    <div className="backup-warning">
                        <strong>Keep your vault passphrase and backup separately.</strong>
                        <p>
                            The backup contains ciphertext only. The server does not receive the vault passphrase or
                            the unwrapped vault key. Restore requires the vault passphrase used when the backup was created.
                            If you lose both the passphrase and all unlocked devices, the data cannot be recovered.
                        </p>
                    </div>

                    <div className="backup-section">
                        <h3>Export encrypted vault</h3>
                        <p>Download the current encrypted vault envelope as a .authpro file.</p>
                        <div className="settings-actions">
                            <button
                                className="std-btn primary"
                                onClick={handleExportEncrypted}
                                disabled={!envelope || loading}
                                aria-label="Export encrypted vault"
                            >
                                🔒 Export encrypted vault
                            </button>
                        </div>
                    </div>

                    <div className="backup-section">
                        <h3>Restore encrypted vault</h3>
                        <p>Only encrypted Kevlify .authpro backups are accepted. Legacy plaintext JSON backups are intentionally rejected.</p>
                        <div className="settings-actions">
                            <button
                                className="std-btn outline"
                                onClick={() => document.getElementById('import-encrypted-vault').click()}
                                disabled={loading}
                                aria-label="Import encrypted vault backup"
                            >
                                📥 Import encrypted vault
                            </button>
                            <input
                                id="import-encrypted-vault"
                                type="file"
                                accept=".authpro,application/json"
                                onChange={handleImportFile}
                                style={{ display: 'none' }}
                            />
                        </div>
                    </div>
                </div>
            </section>

            <section className="settings-section" aria-labelledby="legacy-heading">
                <h2 id="legacy-heading">Legacy plaintext records</h2>
                <div className="settings-card">
                    {legacyStatus.legacyAccountCount > 0 ? (
                        <>
                            <div className="backup-warning">
                                <strong>Legacy OTP records still exist on the server.</strong>
                                <p>
                                    The old web version stored these records in plaintext. They are no longer available through the app's account API, but the old rows remain in the database until you explicitly remove them. They are not automatically imported into the encrypted vault.
                                </p>
                                <p>
                                    Re-scan or manually re-add each account you still need into the encrypted vault first. Verify its generated code against the issuing service before deleting the old row.
                                </p>
                                <p><strong>Records remaining:</strong> {legacyStatus.legacyAccountCount} account(s), {legacyStatus.legacyCategoryCount} categor(ies).</p>
                            </div>
                            <button
                                className="std-btn danger"
                                onClick={handleDeleteLegacyRecords}
                                disabled={legacyCleanupLoading || status !== 'unlocked'}
                            >
                                {legacyCleanupLoading ? 'Removing legacy records…' : 'Delete legacy plaintext records'}
                            </button>
                        </>
                    ) : (
                        <p>No legacy plaintext authenticator records are associated with this account.</p>
                    )}
                </div>
            </section>

            <section className="settings-section" aria-labelledby="security-heading">
                <h2 id="security-heading">Vault security</h2>
                <div className="settings-card">
                    <div className="setting-row">
                        <div>
                            <strong>Client-side vault encryption</strong>
                            <p>
                                The browser generates a random 256-bit vault key. A separate passphrase-derived key
                                wraps it using PBKDF2-HMAC-SHA-256, and AES-256-GCM encrypts the vault before upload.
                                The server stores the encrypted envelope, not plaintext OTP secrets.
                            </p>
                        </div>
                        <span className="badge">Encrypted</span>
                    </div>
                    <div className="setting-row">
                        <div>
                            <strong>Automatic vault locking</strong>
                            <p>The web vault locks when the page is hidden or after five minutes without user activity.</p>
                        </div>
                        <span className="badge">Enabled</span>
                    </div>
                    <div className="field-hint">
                        This reduces server-side exposure; it does not protect an unlocked browser session from malware,
                        malicious browser extensions, or script execution caused by an XSS vulnerability. Keep your
                        browser and operating system updated and use a strong, unique vault passphrase.
                    </div>
                </div>
            </section>

            {user?.role === 'admin' && (
                <section className="settings-section" aria-labelledby="admin-heading">
                    <h2 id="admin-heading">Admin</h2>
                    <div className="settings-card">
                        <p>Admin features coming soon: user management, system logs.</p>
                    </div>
                </section>
            )}

            <BackupPasswordModal
                isOpen={showImportModal}
                onClose={() => {
                    setShowImportModal(false);
                    setPendingImportEnvelope(null);
                }}
                onConfirm={handleImportEncrypted}
                mode="import"
            />
        </article>
    );
}

export default Settings;
