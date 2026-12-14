import React, { createContext, useCallback, useContext, useEffect, useMemo, useState } from 'react';
import { useAuth } from './AuthContext';
import api from '../services/api';
import {
    createVaultEnvelope,
    encryptVaultUpdate,
    unlockVaultEnvelope,
    validateVaultEnvelope,
} from '../utils/vaultCrypto';

const VaultContext = createContext(null);
const EMPTY_DATA = { accounts: [], categories: [] };
const INACTIVITY_LOCK_MS = 5 * 60 * 1000;

function validateVaultData(data) {
    if (!data || !Array.isArray(data.accounts) || !Array.isArray(data.categories)) {
        throw new Error('The vault contents are invalid or unsupported.');
    }
    const accountIds = new Set();
    for (const account of data.accounts) {
        if (!account || typeof account.id !== 'string' || typeof account.secret !== 'string' ||
            typeof account.issuer !== 'string' || accountIds.has(account.id)) {
            throw new Error('The vault contains an invalid authenticator record.');
        }
        accountIds.add(account.id);
    }
    const categoryIds = new Set();
    for (const category of data.categories) {
        if (!category || typeof category.id !== 'string' || typeof category.name !== 'string' ||
            categoryIds.has(category.id)) {
            throw new Error('The vault contains an invalid category record.');
        }
        categoryIds.add(category.id);
    }
    return data;
}

export function VaultProvider({ children }) {
    const { user, loading: authLoading } = useAuth();
    const [status, setStatus] = useState('loading');
    const [envelope, setEnvelope] = useState(null);
    const [vaultKey, setVaultKey] = useState(null);
    const [data, setData] = useState(EMPTY_DATA);
    const [error, setError] = useState('');
    const [legacyStatus, setLegacyStatus] = useState({ legacyAccountCount: 0, legacyCategoryCount: 0 });

    const clearUnlockState = useCallback(() => {
        setVaultKey(null);
        setData(EMPTY_DATA);
    }, []);

    useEffect(() => {
        let active = true;
        clearUnlockState();
        setEnvelope(null);
        setLegacyStatus({ legacyAccountCount: 0, legacyCategoryCount: 0 });
        setError('');

        if (authLoading) {
            setStatus('loading');
            return () => { active = false; };
        }
        if (!user) {
            setStatus('anonymous');
            return () => { active = false; };
        }

        setStatus('loading');
        Promise.all([api.get('/vault'), api.get('/vault/legacy-status')])
            .then(([response, legacy]) => {
                if (!active) return;
                setLegacyStatus({
                    legacyAccountCount: Number(legacy.legacyAccountCount || 0),
                    legacyCategoryCount: Number(legacy.legacyCategoryCount || 0),
                });
                if (response.vault) {
                    validateVaultEnvelope(response.vault);
                    setEnvelope(response.vault);
                    setStatus('locked');
                } else {
                    setEnvelope(null);
                    setStatus('setup');
                }
            })
            .catch((requestError) => {
                if (!active) return;
                setError(requestError.message || 'Could not load encrypted vault metadata.');
                setStatus('error');
            });

        return () => { active = false; };
    }, [user?.id, authLoading, clearUnlockState]);

    const lock = useCallback(() => {
        clearUnlockState();
        setStatus(envelope ? 'locked' : 'setup');
    }, [clearUnlockState, envelope]);

    useEffect(() => {
        if (status !== 'unlocked') return undefined;

        let timeoutId;
        const resetTimer = () => {
            window.clearTimeout(timeoutId);
            timeoutId = window.setTimeout(lock, INACTIVITY_LOCK_MS);
        };
        const onVisibilityChange = () => {
            if (document.visibilityState !== 'visible') lock();
            else resetTimer();
        };
        const activityEvents = ['pointerdown', 'keydown', 'touchstart', 'mousemove'];

        resetTimer();
        activityEvents.forEach((eventName) => window.addEventListener(eventName, resetTimer, { passive: true }));
        document.addEventListener('visibilitychange', onVisibilityChange);

        return () => {
            window.clearTimeout(timeoutId);
            activityEvents.forEach((eventName) => window.removeEventListener(eventName, resetTimer));
            document.removeEventListener('visibilitychange', onVisibilityChange);
        };
    }, [status, lock]);

    const createVault = useCallback(async (passphrase) => {
        setError('');
        const created = await createVaultEnvelope(EMPTY_DATA, passphrase, Number(user?.id));
        await api.put('/vault', { envelope: created.envelope });
        setEnvelope(created.envelope);
        setVaultKey(created.vaultKey);
        setData(EMPTY_DATA);
        setStatus('unlocked');
    }, [user?.id]);

    const unlockVault = useCallback(async (passphrase) => {
        if (!envelope) throw new Error('No encrypted vault exists for this account.');
        setError('');
        const unlocked = await unlockVaultEnvelope(envelope, passphrase, Number(user?.id));
        const validatedData = validateVaultData(unlocked.data);
        setVaultKey(unlocked.vaultKey);
        setData(validatedData);
        setStatus('unlocked');
    }, [envelope, user?.id]);

    const saveVault = useCallback(async (nextData) => {
        if (status !== 'unlocked' || !vaultKey || !envelope) {
            throw new Error('Unlock your vault before making changes.');
        }
        const validatedData = validateVaultData(nextData);
        const nextEnvelope = await encryptVaultUpdate(envelope, validatedData, vaultKey);
        await api.put('/vault', { envelope: nextEnvelope });
        setEnvelope(nextEnvelope);
        setData(validatedData);
    }, [status, vaultKey, envelope]);

    const importVault = useCallback(async (importedEnvelope, passphrase) => {
        validateVaultEnvelope(importedEnvelope);
        const unlocked = await unlockVaultEnvelope(importedEnvelope, passphrase, Number(user?.id));
        const validatedData = validateVaultData(unlocked.data);
        await api.put('/vault', { envelope: importedEnvelope });
        setEnvelope(importedEnvelope);
        setVaultKey(unlocked.vaultKey);
        setData(validatedData);
        setStatus('unlocked');
    }, [user?.id]);

    const deleteLegacyRecords = useCallback(async () => {
        const result = await api.delete('/vault/legacy', {
            confirm: 'DELETE_MY_LEGACY_PLAINTEXT_RECORDS',
        });
        setLegacyStatus({ legacyAccountCount: 0, legacyCategoryCount: 0 });
        return result;
    }, []);

    const value = useMemo(() => ({
        status,
        envelope,
        legacyStatus,
        deleteLegacyRecords,
        accounts: data.accounts,
        categories: data.categories,
        error,
        createVault,
        unlockVault,
        saveVault,
        importVault,
        lock,
    }), [status, envelope, data, error, legacyStatus, deleteLegacyRecords, createVault, unlockVault, saveVault, importVault, lock]);

    return <VaultContext.Provider value={value}>{children}</VaultContext.Provider>;
}

export function useVault() {
    const context = useContext(VaultContext);
    if (!context) throw new Error('useVault must be used within VaultProvider');
    return context;
}
