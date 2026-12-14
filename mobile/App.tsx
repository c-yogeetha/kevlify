import React, { useCallback, useEffect, useRef, useState } from 'react';
import {
  Alert,
  AppState,
  KeyboardAvoidingView,
  Modal,
  Platform,
  Pressable,
  SafeAreaView,
  ScrollView,
  StatusBar,
  StyleSheet,
  Text,
  TextInput,
  View,
} from 'react-native';
import { CameraView, useCameraPermissions } from 'expo-camera';
import * as Clipboard from 'expo-clipboard';
import * as DocumentPicker from 'expo-document-picker';
import * as FileSystem from 'expo-file-system/legacy';
import * as Sharing from 'expo-sharing';
import * as Crypto from 'expo-crypto';
import * as LocalAuthentication from 'expo-local-authentication';
import * as ScreenCapture from 'expo-screen-capture';
import { StatusBar as ExpoStatusBar } from 'expo-status-bar';
import type { OtpAccount } from './src/lib/otp';
import { decodeBase32, generateTotp, parseOtpAuthUri, secondsRemaining } from './src/lib/otp';
import { createLocalVault, hasLocalVault, restoreLocalVault, saveLocalVault, unlockLocalVault } from './src/lib/vaultStore';
import { decryptMobileBackup, encryptMobileBackup, validateEncryptedMobileBackup, type EncryptedMobileBackup } from './src/lib/backupCrypto';

const COLORS = {
  background: '#090B14',
  panel: '#121727',
  panelRaised: '#192138',
  border: '#29344D',
  text: '#F4F6FF',
  muted: '#A0A9C0',
  accent: '#8B7CFF',
  accentSoft: '#26234A',
  danger: '#F07878',
  success: '#65D6A5',
};

type BackupPasswordDialogProps = {
  visible: boolean;
  mode: 'export' | 'restore';
  passphrase: string;
  setPassphrase: (value: string) => void;
  confirmPassphrase: string;
  setConfirmPassphrase: (value: string) => void;
  busy: boolean;
  error: string;
  onConfirm: () => void;
  onClose: () => void;
};

function BackupPasswordDialog({
  visible, mode, passphrase, setPassphrase, confirmPassphrase,
  setConfirmPassphrase, busy, error, onConfirm, onClose,
}: BackupPasswordDialogProps) {
  const exporting = mode === 'export';
  return (
    <Modal visible={visible} transparent animationType="fade" onRequestClose={onClose}>
      <KeyboardAvoidingView style={styles.overlay} behavior={Platform.OS === 'ios' ? 'padding' : undefined}>
        <View style={styles.dialog}>
          <Text style={styles.modalTitle}>{exporting ? 'Create encrypted backup' : 'Restore encrypted backup'}</Text>
          <Text style={styles.modalHint}>
            {exporting
              ? 'This passphrase encrypts the backup file. It is never uploaded. Keep the passphrase separate from the backup file.'
              : 'Enter the backup passphrase. Restoring replaces the local vault on this device. The backup is decrypted locally.'}
          </Text>
          {error ? <Text style={styles.backupError}>{error}</Text> : null}
          <TextInput
            value={passphrase}
            onChangeText={setPassphrase}
            placeholder="Backup passphrase (14+ characters)"
            placeholderTextColor={COLORS.muted}
            style={styles.input}
            secureTextEntry
            autoCapitalize="none"
            autoCorrect={false}
          />
          {exporting ? (
            <TextInput
              value={confirmPassphrase}
              onChangeText={setConfirmPassphrase}
              placeholder="Confirm backup passphrase"
              placeholderTextColor={COLORS.muted}
              style={styles.input}
              secureTextEntry
              autoCapitalize="none"
              autoCorrect={false}
            />
          ) : null}
          <Pressable style={[styles.primaryButton, busy && styles.disabledButton]} disabled={busy || !passphrase} onPress={onConfirm}>
            <Text style={styles.primaryButtonText}>{busy ? 'Processing…' : exporting ? 'Encrypt and share backup' : 'Decrypt and restore vault'}</Text>
          </Pressable>
          <Pressable style={styles.cancelButton} onPress={onClose} disabled={busy}>
            <Text style={styles.cancelButtonText}>Cancel</Text>
          </Pressable>
        </View>
      </KeyboardAvoidingView>
    </Modal>
  );
}

export default function App() {
  const [vaultExists, setVaultExists] = useState(false);
  const [checking, setChecking] = useState(true);
  const [key, setKey] = useState<string | null>(null);
  const [accounts, setAccounts] = useState<OtpAccount[]>([]);
  const [now, setNow] = useState(Date.now());
  const [scannerOpen, setScannerOpen] = useState(false);
  const [permission, requestPermission] = useCameraPermissions();
  const [pendingScan, setPendingScan] = useState<OtpAccount | null>(null);
  const [manualOpen, setManualOpen] = useState(false);
  const [issuer, setIssuer] = useState('');
  const [username, setUsername] = useState('');
  const [secret, setSecret] = useState('');
  const [busy, setBusy] = useState(false);
  const [copiedId, setCopiedId] = useState<string | null>(null);
  const [notice, setNotice] = useState('');
  const [backupModalOpen, setBackupModalOpen] = useState(false);
  const [backupMode, setBackupMode] = useState<'export' | 'restore'>('export');
  const [backupPassphrase, setBackupPassphrase] = useState('');
  const [backupPassphraseConfirm, setBackupPassphraseConfirm] = useState('');
  const [backupError, setBackupError] = useState('');
  const [pendingBackup, setPendingBackup] = useState<EncryptedMobileBackup | null>(null);
  const unlockedRef = useRef(false);
  const lastInteractionRef = useRef(Date.now());
  const scanHandledRef = useRef(false);

  const isUnlocked = key !== null;

  useEffect(() => {
    unlockedRef.current = isUnlocked;
  }, [isUnlocked]);

  useEffect(() => {
    let mounted = true;
    hasLocalVault()
      .then((exists) => { if (mounted) setVaultExists(exists); })
      .catch(() => { if (mounted) setNotice('Could not inspect the local vault database.'); })
      .finally(() => { if (mounted) setChecking(false); });
    return () => { mounted = false; };
  }, []);

  // Clear decrypted account data from React state whenever the app leaves the foreground.
  useEffect(() => {
    const subscription = AppState.addEventListener('change', (state) => {
      if (state !== 'active') {
        if (unlockedRef.current) {
          setAccounts([]);
          setKey(null);
        }
        setScannerOpen(false);
        setPendingScan(null);
        setManualOpen(false);
        setBackupModalOpen(false);
        setBackupPassphrase('');
        setBackupPassphraseConfirm('');
        setBackupError('');
        setPendingBackup(null);
      }
    });
    return () => subscription.remove();
  }, []);

  // Reduce shoulder-surfing and screen-recording exposure while the vault is unlocked.
  useEffect(() => {
    if (isUnlocked) {
      void ScreenCapture.preventScreenCaptureAsync('kevlify-vault');
    } else {
      void ScreenCapture.allowScreenCaptureAsync('kevlify-vault');
    }
    return () => { void ScreenCapture.allowScreenCaptureAsync('kevlify-vault'); };
  }, [isUnlocked]);

  useEffect(() => {
    if (!isUnlocked) return;
    const timer = setInterval(() => setNow(Date.now()), 1000);
    return () => clearInterval(timer);
  }, [isUnlocked]);

  const lockVault = useCallback(() => {
    setAccounts([]);
    setKey(null);
    setScannerOpen(false);
    setPendingScan(null);
    setManualOpen(false);
    setBackupModalOpen(false);
    setBackupPassphrase('');
    setBackupPassphraseConfirm('');
    setBackupError('');
    setPendingBackup(null);
    setNotice('Vault locked. Unlock again to view your codes.');
  }, []);

  useEffect(() => {
    if (!isUnlocked || scannerOpen || manualOpen || backupModalOpen || pendingScan) return;
    const timer = setInterval(() => {
      if (Date.now() - lastInteractionRef.current >= 120_000) lockVault();
    }, 1000);
    return () => clearInterval(timer);
  }, [isUnlocked, scannerOpen, manualOpen, backupModalOpen, pendingScan, lockVault]);

  function registerActivity() {
    lastInteractionRef.current = Date.now();
  }

  async function handleCreateVault() {
    setBusy(true);
    setNotice('');
    try {
      const hardware = await LocalAuthentication.hasHardwareAsync();
      const enrolled = await LocalAuthentication.isEnrolledAsync();
      if (!hardware || !enrolled) {
        throw new Error('Set up Face ID or fingerprint authentication on this device before creating a vault.');
      }
      const result = await createLocalVault();
      setAccounts(result.accounts);
      setKey(result.key);
      setVaultExists(true);
      setNotice('Encrypted local vault created. No accounts have been uploaded.');
    } catch (error) {
      setNotice(error instanceof Error ? error.message : 'Could not create the local vault.');
    } finally {
      setBusy(false);
    }
  }

  async function handleUnlock() {
    setBusy(true);
    setNotice('');
    try {
      const result = await unlockLocalVault();
      setAccounts(result.accounts);
      setKey(result.key);
      setNotice('');
    } catch (error) {
      setNotice(error instanceof Error ? error.message : 'Could not unlock the local vault.');
    } finally {
      setBusy(false);
    }
  }

  function closeBackupDialog() {
    setBackupModalOpen(false);
    setBackupPassphrase('');
    setBackupPassphraseConfirm('');
    setPendingBackup(null);
  }

  async function pickEncryptedBackup() {
    try {
      const result = await DocumentPicker.getDocumentAsync({
        type: '*/*',
        copyToCacheDirectory: true,
        multiple: false,
      });
      if (result.canceled || !result.assets[0]) return;
      const asset = result.assets[0];
      if (asset.size && asset.size > 1_600_000) throw new Error('The backup file is too large.');
      const raw = await FileSystem.readAsStringAsync(asset.uri);
      if (raw.length > 1_600_000) throw new Error('The backup file is too large.');
      const parsed: unknown = JSON.parse(raw);
      setPendingBackup(validateEncryptedMobileBackup(parsed));
      setBackupMode('restore');
      setBackupPassphrase('');
      setBackupPassphraseConfirm('');
      setBackupError('');
      setBackupModalOpen(true);
      setNotice('Encrypted backup selected. Enter its backup passphrase to restore.');
    } catch (error) {
      setNotice(error instanceof Error ? error.message : 'Could not read the selected backup.');
    }
  }

  function openBackupExport() {
    setBackupMode('export');
    setPendingBackup(null);
    setBackupPassphrase('');
    setBackupPassphraseConfirm('');
    setBackupError('');
    setBackupModalOpen(true);
  }

  async function handleBackupConfirm() {
    setBusy(true);
    setNotice('');
    setBackupError('');
    try {
      if (backupMode === 'export') {
        if (backupPassphrase !== backupPassphraseConfirm) {
          throw new Error('Backup passphrases do not match.');
        }
        if (backupPassphrase.length < 14) {
          throw new Error('Use a backup passphrase with at least 14 characters.');
        }
        const backup = await encryptMobileBackup(
          { version: 1, accounts, exportedAt: new Date().toISOString() },
          backupPassphrase,
          await Crypto.getRandomBytesAsync(16),
          await Crypto.getRandomBytesAsync(12),
        );
        const fileName = `kevlify-mobile-backup-${Date.now()}.authpro`;
        const fileUri = `${FileSystem.cacheDirectory}${fileName}`;
        await FileSystem.writeAsStringAsync(fileUri, JSON.stringify(backup), { encoding: FileSystem.EncodingType.UTF8 });
        if (!(await Sharing.isAvailableAsync())) throw new Error('System file sharing is unavailable on this device.');
        setBackupModalOpen(false);
        await Sharing.shareAsync(fileUri, {
          mimeType: 'application/json',
          dialogTitle: 'Save your encrypted Kevlify backup',
          UTI: 'public.json',
        });
        setNotice('Encrypted backup created. Store the file and backup passphrase separately.');
      } else {
        if (!pendingBackup) throw new Error('Select an encrypted backup file first.');
        const restored = await decryptMobileBackup(pendingBackup, backupPassphrase) as { version?: number; accounts?: OtpAccount[] };
        if (restored.version !== 1 || !Array.isArray(restored.accounts)) throw new Error('The decrypted backup has an invalid structure.');
        const restoredAccounts = restored.accounts.map((account) => {
          if (!account || typeof account.id !== 'string' || typeof account.issuer !== 'string' ||
              typeof account.username !== 'string' || typeof account.secret !== 'string' ||
              !['SHA1', 'SHA256', 'SHA512'].includes(account.algorithm) ||
              ![6, 7, 8].includes(account.digits) || !Number.isInteger(account.period) ||
              account.period < 15 || account.period > 120) {
            throw new Error('The backup contains an unsupported authenticator record.');
          }
          decodeBase32(account.secret);
          return account;
        });
        const replacement = await restoreLocalVault(restoredAccounts);
        setAccounts(replacement.accounts);
        setKey(replacement.key);
        setVaultExists(true);
        setBackupModalOpen(false);
        setPendingBackup(null);
        setBackupPassphrase('');
        setBackupPassphraseConfirm('');
        setNotice(`Restored ${replacement.accounts.length} authenticator(s) into a new encrypted local vault.`);
      }
    } catch (error) {
      setBackupError(error instanceof Error ? error.message : 'The backup operation failed.');
    } finally {
      setBusy(false);
      if (backupMode === 'export') {
        setBackupPassphrase('');
        setBackupPassphraseConfirm('');
      }
    }
  }

  async function persistAccounts(next: OtpAccount[]) {
    if (!key) throw new Error('Unlock the vault before changing accounts.');
    await saveLocalVault(next, key);
    setAccounts(next);
  }

  async function addAccount(account: OtpAccount) {
    if (accounts.some((existing) => existing.issuer.toLowerCase() === account.issuer.toLowerCase()
      && existing.username.toLowerCase() === account.username.toLowerCase())) {
      throw new Error('An account with this service and username already exists.');
    }
    await persistAccounts([...accounts, account]);
    setPendingScan(null);
    setManualOpen(false);
    setIssuer('');
    setUsername('');
    setSecret('');
    setNotice(`Added ${account.issuer} to this device.`);
  }

  async function handleScanResult(data: string) {
    if (scanHandledRef.current) return;
    scanHandledRef.current = true;
    setScannerOpen(false);
    try {
      const parsed = parseOtpAuthUri(data, Crypto.randomUUID());
      setPendingScan(parsed);
      setNotice('QR scanned. Review the service and account before saving.');
    } catch (error) {
      setNotice(error instanceof Error ? error.message : 'This QR code could not be imported.');
      scanHandledRef.current = false;
    }
  }

  async function openScanner() {
    setNotice('');
    if (!permission?.granted) {
      const result = await requestPermission();
      if (!result.granted) {
        setNotice('Camera permission is required to scan authenticator QR codes.');
        return;
      }
    }
    scanHandledRef.current = false;
    setScannerOpen(true);
  }

  async function handleManualAdd() {
    try {
      const normalizedSecret = secret.replace(/[=\s-]/g, '').toUpperCase();
      decodeBase32(normalizedSecret);
      if (!issuer.trim()) throw new Error('Enter the service name.');
      await addAccount({
        id: Crypto.randomUUID(),
        issuer: issuer.trim(),
        username: username.trim(),
        secret: normalizedSecret,
        algorithm: 'SHA1',
        digits: 6,
        period: 30,
        createdAt: Date.now(),
      });
    } catch (error) {
      setNotice(error instanceof Error ? error.message : 'Could not add this account.');
    }
  }

  async function copyCode(account: OtpAccount) {
    try {
      await Clipboard.setStringAsync(generateTotp(account, now));
      setCopiedId(account.id);
      setTimeout(() => setCopiedId((current) => current === account.id ? null : current), 1800);
    } catch {
      setNotice('Clipboard access failed. You can still read the displayed code.');
    }
  }

  function confirmDelete(account: OtpAccount) {
    Alert.alert(
      'Remove authenticator?',
      `Remove ${account.issuer} from this device? This cannot be undone here.`,
      [
        { text: 'Cancel', style: 'cancel' },
        {
          text: 'Remove',
          style: 'destructive',
          onPress: async () => {
            try {
              await persistAccounts(accounts.filter((item) => item.id !== account.id));
              setNotice(`${account.issuer} removed from this device.`);
            } catch {
              setNotice('Could not update the encrypted vault.');
            }
          },
        },
      ],
    );
  }

  if (checking) {
    return (
      <SafeAreaView style={styles.centerScreen}>
        <StatusBar barStyle="light-content" />
        <Text style={styles.brand}>Kevlify</Text>
        <Text style={styles.muted}>Checking local vault…</Text>
      </SafeAreaView>
    );
  }

  if (!isUnlocked) {
    return (
      <SafeAreaView style={styles.centerScreen}>
        <StatusBar barStyle="light-content" />
        <View style={styles.lockIcon}><Text style={styles.lockIconText}>K</Text></View>
        <Text style={styles.brand}>Kevlify Authenticator</Text>
        <Text style={styles.subtitle}>Private, encrypted, on this device</Text>
        <View style={styles.infoCard}>
          <Text style={styles.infoTitle}>{vaultExists ? 'Your vault is locked' : 'Create your local vault'}</Text>
          <Text style={styles.infoText}>
            {vaultExists
              ? 'Unlock with your device authentication to access your authenticator codes.'
              : 'Your OTP secrets will be encrypted before they are written to local storage. The key is protected by your device secure storage.'}
          </Text>
          <Text style={styles.localOnly}>OFFLINE-ONLY · NO CLOUD SYNC · NO SERVER REQUESTS</Text>
        </View>
        <Pressable
          style={[styles.primaryButton, busy && styles.disabledButton]}
          disabled={busy}
          onPress={vaultExists ? handleUnlock : handleCreateVault}
        >
          <Text style={styles.primaryButtonText}>
            {busy ? 'Please wait…' : vaultExists ? 'Unlock with biometrics' : 'Create secure vault'}
          </Text>
        </Pressable>
        <Pressable style={styles.smallButton} onPress={pickEncryptedBackup} disabled={busy}>
          <Text style={styles.smallButtonText}>Restore from encrypted backup</Text>
        </Pressable>
        {notice ? <Text style={styles.notice}>{notice}</Text> : null}
        <Text style={styles.footerNote}>No cloud sync. Use encrypted backups to move or recover your vault on another device.</Text>
        <BackupPasswordDialog
          visible={backupModalOpen}
          mode={backupMode}
          passphrase={backupPassphrase}
          setPassphrase={setBackupPassphrase}
          confirmPassphrase={backupPassphraseConfirm}
          setConfirmPassphrase={setBackupPassphraseConfirm}
          busy={busy}
          error={backupError}
          onConfirm={handleBackupConfirm}
          onClose={closeBackupDialog}
        />
        <ExpoStatusBar style="light" />
      </SafeAreaView>
    );
  }

  return (
    <SafeAreaView style={styles.screen} onTouchStart={registerActivity}>
      <StatusBar barStyle="light-content" />
      <View style={styles.header}>
        <View>
          <Text style={styles.brandSmall}>Kevlify</Text>
          <Text style={styles.headerSubtitle}>Authenticator</Text>
        </View>
        <Pressable onPress={lockVault} style={styles.lockButton}>
          <Text style={styles.lockButtonText}>Lock vault</Text>
        </Pressable>
      </View>

      <View style={styles.statusStrip}>
        <View style={styles.statusDot} />
        <Text style={styles.statusText}>ENCRYPTED ON THIS DEVICE</Text>
        <Text style={styles.localTag}>LOCAL ONLY</Text>
      </View>

      <View style={styles.backupActions}>
        <Pressable onPress={openBackupExport} style={styles.smallButton}>
          <Text style={styles.smallButtonText}>Export encrypted backup</Text>
        </Pressable>
        <Pressable onPress={pickEncryptedBackup} style={styles.smallButton}>
          <Text style={styles.smallButtonText}>Restore backup</Text>
        </Pressable>
      </View>

      <View style={styles.sectionHeader}>
        <View>
          <Text style={styles.sectionTitle}>Your accounts</Text>
          <Text style={styles.muted}>{accounts.length} authenticator{accounts.length === 1 ? '' : 's'}</Text>
        </View>
        <View style={styles.addButtons}>
          <Pressable onPress={() => setManualOpen(true)} style={styles.smallButton}>
            <Text style={styles.smallButtonText}>Add</Text>
          </Pressable>
          <Pressable onPress={openScanner} style={styles.scanButton}>
            <Text style={styles.scanButtonText}>Scan QR</Text>
          </Pressable>
        </View>
      </View>

      {notice ? <Text style={styles.noticeInline}>{notice}</Text> : null}

      <ScrollView contentContainerStyle={styles.listContent}>
        {accounts.length === 0 ? (
          <View style={styles.emptyCard}>
            <Text style={styles.emptyTitle}>No accounts yet</Text>
            <Text style={styles.infoText}>Scan a TOTP setup QR code or add a secret manually. The secret is encrypted before it is saved on this device.</Text>
            <Pressable style={styles.primaryButton} onPress={openScanner}>
              <Text style={styles.primaryButtonText}>Scan your first QR code</Text>
            </Pressable>
          </View>
        ) : accounts.map((account) => {
          const code = generateTotp(account, now);
          const remaining = secondsRemaining(now, account.period);
          const progress = remaining / account.period;
          return (
            <View key={account.id} style={styles.accountCard}>
              <View style={styles.accountTop}>
                <View style={styles.accountAvatar}><Text style={styles.avatarText}>{account.issuer.slice(0, 1).toUpperCase()}</Text></View>
                <View style={styles.accountIdentity}>
                  <Text style={styles.accountIssuer} numberOfLines={1}>{account.issuer}</Text>
                  <Text style={styles.accountUsername} numberOfLines={1}>{account.username || 'Authenticator account'}</Text>
                </View>
                <Pressable onPress={() => confirmDelete(account)} style={styles.moreButton}>
                  <Text style={styles.moreButtonText}>×</Text>
                </Pressable>
              </View>

              <Pressable onPress={() => copyCode(account)} style={styles.codeButton} accessibilityRole="button" accessibilityLabel={`Copy code for ${account.issuer}`}>
                <Text style={styles.codeText}>{code.slice(0, Math.ceil(code.length / 2))} {code.slice(Math.ceil(code.length / 2))}</Text>
                <Text style={styles.copyHint}>{copiedId === account.id ? 'Copied' : 'Tap to copy'}</Text>
              </Pressable>

              <View style={styles.timerRow}>
                <View style={styles.progressTrack}>
                  <View style={[styles.progressFill, { width: `${progress * 100}%` }]} />
                </View>
                <Text style={styles.timerText}>{remaining}s</Text>
              </View>
            </View>
          );
        })}
        <Text style={styles.footerNoteList}>Codes are generated locally. They are not sent to Kevlify servers or analytics services.</Text>
      </ScrollView>

      <Modal visible={scannerOpen} animationType="slide" onRequestClose={() => setScannerOpen(false)}>
        <SafeAreaView style={styles.modalScreen}>
          <View style={styles.modalHeader}>
            <Text style={styles.modalTitle}>Scan authenticator QR</Text>
            <Pressable onPress={() => setScannerOpen(false)}><Text style={styles.closeText}>Close</Text></Pressable>
          </View>
          <Text style={styles.modalHint}>Point the rear camera at a TOTP setup QR code. Review details before saving.</Text>
          <View style={styles.cameraFrame}>
            <CameraView
              style={StyleSheet.absoluteFill}
              facing="back"
              barcodeScannerSettings={{ barcodeTypes: ['qr'] }}
              onBarcodeScanned={({ data }) => { void handleScanResult(data); }}
            />
          </View>
          <Text style={styles.muted}>Do not scan QR codes sent by people you do not trust.</Text>
        </SafeAreaView>
      </Modal>

      <Modal visible={!!pendingScan} animationType="fade" transparent onRequestClose={() => setPendingScan(null)}>
        <View style={styles.overlay}>
          <View style={styles.dialog}>
            <Text style={styles.modalTitle}>Review scanned account</Text>
            <Text style={styles.accountIssuer}>{pendingScan?.issuer}</Text>
            <Text style={styles.accountUsername}>{pendingScan?.username || 'No username provided'}</Text>
            <Text style={styles.modalHint}>The secret is not shown here. Confirm only if this is the account you intended to add.</Text>
            <Pressable
              style={styles.primaryButton}
              onPress={async () => {
                if (!pendingScan) return;
                try { await addAccount(pendingScan); scanHandledRef.current = false; }
                catch (error) { setNotice(error instanceof Error ? error.message : 'Could not save account.'); }
              }}
            >
              <Text style={styles.primaryButtonText}>Encrypt and save on device</Text>
            </Pressable>
            <Pressable style={styles.cancelButton} onPress={() => { setPendingScan(null); scanHandledRef.current = false; }}>
              <Text style={styles.cancelButtonText}>Discard QR data</Text>
            </Pressable>
          </View>
        </View>
      </Modal>

      <Modal visible={manualOpen} animationType="slide" transparent onRequestClose={() => setManualOpen(false)}>
        <KeyboardAvoidingView style={styles.overlay} behavior={Platform.OS === 'ios' ? 'padding' : undefined}>
          <View style={styles.dialog}>
            <Text style={styles.modalTitle}>Add authenticator manually</Text>
            <TextInput value={issuer} onChangeText={setIssuer} placeholder="Service name" placeholderTextColor={COLORS.muted} style={styles.input} autoCapitalize="words" />
            <TextInput value={username} onChangeText={setUsername} placeholder="Account (optional)" placeholderTextColor={COLORS.muted} style={styles.input} autoCapitalize="none" />
            <TextInput value={secret} onChangeText={setSecret} placeholder="Base32 secret" placeholderTextColor={COLORS.muted} style={styles.input} autoCapitalize="characters" autoCorrect={false} secureTextEntry />
            <Text style={styles.modalHint}>TOTP · SHA-1 · 6 digits · 30 seconds</Text>
            <Pressable style={styles.primaryButton} onPress={handleManualAdd}><Text style={styles.primaryButtonText}>Encrypt and save</Text></Pressable>
            <Pressable style={styles.cancelButton} onPress={() => setManualOpen(false)}><Text style={styles.cancelButtonText}>Cancel</Text></Pressable>
          </View>
        </KeyboardAvoidingView>
      </Modal>

      <BackupPasswordDialog
        visible={backupModalOpen}
        mode={backupMode}
        passphrase={backupPassphrase}
        setPassphrase={setBackupPassphrase}
        confirmPassphrase={backupPassphraseConfirm}
        setConfirmPassphrase={setBackupPassphraseConfirm}
        busy={busy}
        error={backupError}
        onConfirm={handleBackupConfirm}
        onClose={closeBackupDialog}
      />
      <ExpoStatusBar style="light" />
    </SafeAreaView>
  );
}

const styles = StyleSheet.create({
  screen: { flex: 1, backgroundColor: COLORS.background },
  centerScreen: { flex: 1, backgroundColor: COLORS.background, alignItems: 'center', justifyContent: 'center', padding: 24 },
  header: { paddingHorizontal: 22, paddingTop: 12, paddingBottom: 18, flexDirection: 'row', justifyContent: 'space-between', alignItems: 'center' },
  brand: { fontSize: 28, fontWeight: '800', letterSpacing: -0.6, color: COLORS.text, marginTop: 18 },
  brandSmall: { color: COLORS.text, fontSize: 25, fontWeight: '800', letterSpacing: -0.5 },
  subtitle: { color: COLORS.muted, fontSize: 14, marginTop: 8 },
  headerSubtitle: { color: COLORS.muted, fontSize: 13, marginTop: 2 },
  lockIcon: { width: 74, height: 74, borderRadius: 24, backgroundColor: COLORS.accentSoft, alignItems: 'center', justifyContent: 'center', borderWidth: 1, borderColor: COLORS.border },
  lockIconText: { color: COLORS.accent, fontSize: 34, fontWeight: '800' },
  infoCard: { backgroundColor: COLORS.panel, borderWidth: 1, borderColor: COLORS.border, borderRadius: 20, padding: 20, marginTop: 30, width: '100%', maxWidth: 420 },
  infoTitle: { fontSize: 18, color: COLORS.text, fontWeight: '700', marginBottom: 10 },
  infoText: { color: COLORS.muted, fontSize: 14, lineHeight: 21 },
  localOnly: { color: COLORS.success, fontSize: 10, fontWeight: '800', letterSpacing: 0.8, marginTop: 18 },
  primaryButton: { backgroundColor: COLORS.accent, paddingVertical: 15, paddingHorizontal: 18, borderRadius: 13, alignItems: 'center', justifyContent: 'center', marginTop: 18 },
  primaryButtonText: { color: '#FFFFFF', fontWeight: '800', fontSize: 14 },
  disabledButton: { opacity: 0.55 },
  notice: { color: COLORS.muted, fontSize: 13, lineHeight: 20, textAlign: 'center', marginTop: 18, maxWidth: 420 },
  noticeInline: { marginHorizontal: 20, marginBottom: 10, color: COLORS.muted, backgroundColor: COLORS.panel, padding: 12, borderRadius: 10, lineHeight: 19 },
  muted: { color: COLORS.muted, fontSize: 12 },
  footerNote: { color: '#77819A', fontSize: 11, textAlign: 'center', maxWidth: 360, lineHeight: 18, marginTop: 28 },
  footerNoteList: { color: '#77819A', fontSize: 11, lineHeight: 17, textAlign: 'center', marginHorizontal: 18, marginTop: 10, marginBottom: 28 },
  lockButton: { borderWidth: 1, borderColor: COLORS.border, paddingHorizontal: 14, paddingVertical: 9, borderRadius: 10 },
  lockButtonText: { color: COLORS.muted, fontSize: 12, fontWeight: '700' },
  statusStrip: { marginHorizontal: 20, paddingVertical: 10, paddingHorizontal: 12, borderRadius: 10, borderWidth: 1, borderColor: '#24463E', backgroundColor: '#0E211F', flexDirection: 'row', alignItems: 'center' },
  statusDot: { width: 7, height: 7, borderRadius: 4, backgroundColor: COLORS.success, marginRight: 8 },
  statusText: { flex: 1, color: COLORS.success, fontSize: 9, fontWeight: '800', letterSpacing: 0.8 },
  backupActions: { flexDirection: 'row', gap: 8, marginHorizontal: 20, marginTop: 12 },
  localTag: { color: COLORS.muted, fontSize: 9, fontWeight: '700' },
  sectionHeader: { marginHorizontal: 20, marginTop: 25, marginBottom: 13, flexDirection: 'row', justifyContent: 'space-between', alignItems: 'center' },
  sectionTitle: { color: COLORS.text, fontWeight: '800', fontSize: 19 },
  addButtons: { flexDirection: 'row', gap: 8 },
  smallButton: { backgroundColor: COLORS.panelRaised, paddingHorizontal: 15, paddingVertical: 10, borderRadius: 10, borderWidth: 1, borderColor: COLORS.border },
  smallButtonText: { color: COLORS.text, fontSize: 12, fontWeight: '700' },
  scanButton: { backgroundColor: COLORS.accent, paddingHorizontal: 15, paddingVertical: 10, borderRadius: 10 },
  scanButtonText: { color: '#FFFFFF', fontSize: 12, fontWeight: '800' },
  listContent: { paddingHorizontal: 18, paddingBottom: 24 },
  emptyCard: { marginTop: 12, borderRadius: 18, padding: 22, backgroundColor: COLORS.panel, borderWidth: 1, borderColor: COLORS.border },
  emptyTitle: { color: COLORS.text, fontSize: 17, fontWeight: '700', marginBottom: 9 },
  accountCard: { backgroundColor: COLORS.panel, borderRadius: 17, borderWidth: 1, borderColor: COLORS.border, padding: 16, marginBottom: 12 },
  accountTop: { flexDirection: 'row', alignItems: 'center' },
  accountAvatar: { width: 40, height: 40, borderRadius: 13, backgroundColor: COLORS.accentSoft, alignItems: 'center', justifyContent: 'center', marginRight: 11 },
  avatarText: { color: COLORS.accent, fontSize: 17, fontWeight: '800' },
  accountIdentity: { flex: 1 },
  accountIssuer: { color: COLORS.text, fontSize: 15, fontWeight: '700' },
  accountUsername: { color: COLORS.muted, fontSize: 12, marginTop: 3 },
  moreButton: { width: 34, height: 34, borderRadius: 10, alignItems: 'center', justifyContent: 'center', backgroundColor: COLORS.panelRaised },
  moreButtonText: { color: COLORS.danger, fontSize: 25, lineHeight: 27 },
  codeButton: { paddingVertical: 18, alignItems: 'center' },
  codeText: { color: COLORS.text, fontSize: 34, fontWeight: '700', letterSpacing: 4, fontVariant: ['tabular-nums'] },
  copyHint: { color: COLORS.muted, fontSize: 10, marginTop: 6 },
  timerRow: { flexDirection: 'row', alignItems: 'center', gap: 10 },
  progressTrack: { flex: 1, height: 5, backgroundColor: '#2A3450', borderRadius: 4, overflow: 'hidden' },
  progressFill: { height: 5, backgroundColor: COLORS.accent, borderRadius: 4 },
  timerText: { color: COLORS.muted, fontSize: 10, width: 25, textAlign: 'right' },
  modalScreen: { flex: 1, backgroundColor: COLORS.background, padding: 18 },
  modalHeader: { flexDirection: 'row', alignItems: 'center', justifyContent: 'space-between', marginBottom: 10 },
  modalTitle: { color: COLORS.text, fontSize: 19, fontWeight: '800', marginBottom: 8 },
  closeText: { color: COLORS.accent, fontWeight: '700', padding: 8 },
  modalHint: { color: COLORS.muted, fontSize: 12, lineHeight: 18, marginBottom: 16 },
  backupError: { color: COLORS.danger, fontSize: 12, lineHeight: 18, marginBottom: 8 },
  cameraFrame: { height: 390, borderRadius: 18, overflow: 'hidden', backgroundColor: '#000000', marginVertical: 16 },
  overlay: { flex: 1, backgroundColor: 'rgba(0,0,0,0.78)', justifyContent: 'center', padding: 20 },
  dialog: { backgroundColor: COLORS.panel, borderRadius: 20, padding: 20, borderWidth: 1, borderColor: COLORS.border, maxWidth: 480, width: '100%', alignSelf: 'center' },
  cancelButton: { alignItems: 'center', paddingVertical: 14, marginTop: 5 },
  cancelButtonText: { color: COLORS.muted, fontSize: 13, fontWeight: '700' },
  input: { backgroundColor: COLORS.background, color: COLORS.text, borderColor: COLORS.border, borderWidth: 1, borderRadius: 11, padding: 13, marginTop: 10, fontSize: 14 },
});
