import { execFileSync } from 'node:child_process';
import crypto from 'node:crypto';
import fs from 'node:fs';
import os from 'node:os';
import { currentTimestamp, logPlatformAudit, sqlite } from './db.ts';

export type LicenseType = 'demo' | 'monthly' | 'annual' | 'lifetime';

export type LicenseModuleKey =
  | 'pos'
  | 'inventories'
  | 'warehouses'
  | 'purchasing'
  | 'clinical'
  | 'accounting'
  | 'hr'
  | 'reports'
  | 'enterprise';

export type LicenseModulesMap = Record<LicenseModuleKey, boolean>;

export const ALL_LICENSE_MODULES: LicenseModulesMap = {
  pos: true,
  inventories: true,
  warehouses: true,
  purchasing: true,
  clinical: true,
  accounting: true,
  hr: true,
  reports: true,
  enterprise: true,
};

export const LICENSE_MODULE_LABELS: Record<LicenseModuleKey, { label: string; description: string }> = {
  pos: { label: 'نقطة البيع والكاشير (POS)', description: 'البيع السريع، الورديات، تعليق الفواتير، والمرتجعات' },
  inventories: { label: 'الأدوية والمخزون (FEFO)', description: 'الأصناف، التصنيفات، التشغيلات، والباركود' },
  warehouses: { label: 'المستودعات والتحويلات', description: 'المخازن، التحويلات بين الفروع، الجرد، والتالف' },
  purchasing: { label: 'المشتريات والموردون', description: 'أوامر الشراء، الفواتير، الموردون، ومرتجع المشتريات' },
  clinical: { label: 'العملاء والوصفات الطبية', description: 'المرضى، الأطباء، الوصفات الطبية، وحد الائتمان' },
  accounting: { label: 'الحسابات والأستاذ العام', description: 'شجرة الحسابات، القيود، السندات، الصناديق، والميزانية' },
  hr: { label: 'شؤون الموظفين (HR)', description: 'الموظفون، الحضور، الرواتب، العمولات، وسجل التدقيق' },
  reports: { label: 'التقارير التحليلية', description: 'تقارير المبيعات، الأرباح، المخزون، والتحليلات الذكية' },
  enterprise: { label: 'المركز المتقدم والتأمين', description: 'شركات التأمين، الفروع، العروض، التقييم، والتكاملات' },
};

export interface HardwareAttributes {
  motherboard: string;
  cpu: string;
  disk: string;
  mac: string;
  platform: string;
  hostname: string;
}

export interface HardwareFingerprintResult {
  machineId: string;
  machineIdHash: string;
  rawSeedHash: string;
  attributes: HardwareAttributes;
}

export const LICENSING_CONTACT_PHONE = '777146387';
export const LICENSING_PRE_EXPIRY_DAYS = 7;

export function buildLicensingWhatsappUrl(machineId?: string, customerName?: string): string {
  const parts = [
    'السلام عليكم، أرجو المساعدة بخصوص تجديد/تفعيل ترخيص نظام إدارة الصيدلية (إتقان سوفت).',
    machineId ? `بصمة الجهاز: ${machineId}` : '',
    customerName ? `الصيدلية: ${customerName}` : '',
  ].filter(Boolean);
  return `https://wa.me/967${LICENSING_CONTACT_PHONE}?text=${encodeURIComponent(parts.join('\n'))}`;
}

export interface LicensePayload {
  v: 1;
  licenseId: string;
  machineId: string; // OMNI-XXXX-XXXX-XXXX or '*' for multi-device master key
  licenseType: LicenseType;
  issuedAt: string;
  expiresAt: string | null; // ISO datetime string or null for lifetime
  modules: LicenseModulesMap;
  customerName?: string;
  notes?: string;
  loginUsername?: string;
  loginPassword?: string;
  nonce: string;
}

export interface SystemLicenseStatus {
  machineId: string;
  hardwareAttributes: HardwareAttributes;
  licenseId: string;
  licenseType: LicenseType;
  valid: boolean;
  expired: boolean;
  expiringSoon: boolean;
  clockTampered: boolean;
  machineMismatch: boolean;
  tamperedStorage: boolean;
  issuedAt: string;
  expiresAt: string | null;
  daysRemaining: number | null;
  hoursRemaining: number | null;
  customerName: string;
  notes: string;
  activatedBy: string;
  activatedAt: string;
  lastVerifiedAt: string;
  modules: LicenseModulesMap;
  blockReason: string;
  warningMessage: string;
  licensingContactPhone: string;
  licensingWhatsappUrl: string;
  bypassActive?: boolean;
}

export interface LicenseLogRecord {
  id: number;
  event_type: string;
  machine_id: string;
  code_preview: string;
  license_type: string;
  status: string;
  details: string;
  actor_name: string;
  created_at: string;
}

const CLOCK_BACKWARD_TOLERANCE_MS = 5 * 60 * 1000; // 5 minutes NTP tolerance
const WATERMARK_UPDATE_INTERVAL_MS = 60 * 1000; // update watermark every 60s
const CODE_PREFIX = 'OMNI-LIC1.';

function getMasterKeyMaterial(): Buffer {
  const envSecret = process.env.OMNI_LICENSE_SECRET?.trim();
  if (envSecret && envSecret.length >= 8) {
    return crypto.createHash('sha256').update(`itqan:omni:env:${envSecret}`).digest();
  }
  // Deterministic offline KDF for local desktop / standalone execution when env secret is unset
  const parts = ['itQAN-Soft', 'Omni-Pharmacy-ERP', 'Offline-Licensing-v1', '2026'];
  return crypto.scryptSync(parts.join('::'), 'omni-pharm-salt-v1', 32);
}

function getActivationEncryptionKey(): Buffer {
  return crypto.createHash('sha256').update(Buffer.concat([getMasterKeyMaterial(), Buffer.from(':aes-gcm-v1')])).digest();
}

function getActivationSigningKey(): Buffer {
  return crypto.createHash('sha256').update(Buffer.concat([getMasterKeyMaterial(), Buffer.from(':hmac-sig-v1')])).digest();
}

function safeExecFile(cmd: string, args: string[]): string {
  try {
    return execFileSync(cmd, args, {
      timeout: 1800,
      windowsHide: true,
      encoding: 'utf8',
      stdio: ['ignore', 'pipe', 'ignore'],
    }).trim();
  } catch {
    return '';
  }
}

function safeReadText(filePath: string): string {
  try {
    return fs.readFileSync(filePath, 'utf8').trim();
  } catch {
    return '';
  }
}

function parseWmicOutput(raw: string): string {
  if (!raw) return '';
  const lines = raw
    .split(/\r?\n/)
    .map((l) => l.trim())
    .filter((l) => l && !/^(serialnumber|uuid|processorid)$/i.test(l));
  return lines[0] || '';
}

function detectMotherboardId(): string {
  const plat = process.platform;
  if (plat === 'win32') {
    const uuid = parseWmicOutput(safeExecFile('wmic', ['csproduct', 'get', 'uuid']));
    const board = parseWmicOutput(safeExecFile('wmic', ['baseboard', 'get', 'serialnumber']));
    const combined = [uuid, board].filter(Boolean).join('/');
    if (combined) return combined;
    const ps = safeExecFile('powershell', [
      '-NoProfile',
      '-Command',
      '(Get-CimInstance Win32_ComputerSystemProduct).UUID',
    ]);
    if (ps) return ps.split(/\r?\n/)[0]?.trim() || '';
  } else if (plat === 'linux') {
    const productUuid = safeReadText('/sys/class/dmi/id/product_uuid');
    const boardSerial = safeReadText('/sys/class/dmi/id/board_serial');
    const machineId = safeReadText('/etc/machine-id') || safeReadText('/var/lib/dbus/machine-id');
    const combined = [productUuid, boardSerial, machineId].filter(Boolean).join('/');
    if (combined) return combined;
  } else if (plat === 'darwin') {
    const io = safeExecFile('ioreg', ['-rd1', '-c', 'IOPlatformExpertDevice']);
    const match = io.match(/"IOPlatformUUID"\s*=\s*"([^"]+)"/);
    if (match?.[1]) return match[1];
  }
  return `HOST-${os.hostname()}-${os.arch()}`;
}

function detectCpuId(): string {
  const plat = process.platform;
  if (plat === 'win32') {
    const cpuId = parseWmicOutput(safeExecFile('wmic', ['cpu', 'get', 'processorid']));
    if (cpuId) return cpuId;
  } else if (plat === 'linux') {
    const cpuinfo = safeReadText('/proc/cpuinfo');
    const serialMatch = cpuinfo.match(/^Serial\s*:\s*(.+)$/im);
    if (serialMatch?.[1]) return serialMatch[1].trim();
  }
  const cpus = os.cpus();
  const model = cpus[0]?.model?.trim() || 'generic-cpu';
  return `${model} (${cpus.length}c-${os.arch()})`;
}

function detectDiskId(): string {
  const plat = process.platform;
  if (plat === 'win32') {
    const diskSerial = parseWmicOutput(safeExecFile('wmic', ['diskdrive', 'get', 'serialnumber']));
    if (diskSerial) return diskSerial;
    const psDisk = safeExecFile('powershell', [
      '-NoProfile',
      '-Command',
      '(Get-CimInstance Win32_PhysicalMedia | Select-Object -First 1 -ExpandProperty SerialNumber)',
    ]);
    if (psDisk) return psDisk.trim();
  } else if (plat === 'linux') {
    try {
      const uuids = fs.readdirSync('/dev/disk/by-uuid').sort();
      if (uuids.length > 0) return uuids[0];
    } catch {
      // ignore
    }
    try {
      const blocks = fs.readdirSync('/sys/block').sort();
      for (const b of blocks) {
        const ser = safeReadText(`/sys/block/${b}/device/serial`);
        if (ser) return ser;
      }
    } catch {
      // ignore
    }
    const machineId = safeReadText('/etc/machine-id');
    if (machineId) return `DISK-${machineId.slice(0, 16)}`;
  } else if (plat === 'darwin') {
    const sp = safeExecFile('diskutil', ['info', '/']);
    const match = sp.match(/Volume UUID:\s*([A-F0-9-]+)/i);
    if (match?.[1]) return match[1];
  }
  return `VOL-${os.hostname()}-${process.platform}`;
}

function detectPrimaryMac(): string {
  const ifaces = os.networkInterfaces();
  const macs: string[] = [];
  for (const [name, entries] of Object.entries(ifaces)) {
    if (!entries) continue;
    for (const entry of entries) {
      if (!entry.internal && entry.mac && entry.mac !== '00:00:00:00:00:00') {
        macs.push(`${name}:${entry.mac.toLowerCase()}`);
      }
    }
  }
  macs.sort();
  if (macs.length > 0) {
    return macs[0].split(':').slice(1).join(':').toUpperCase();
  }
  return '02:00:00:00:00:01';
}

let cachedFingerprint: HardwareFingerprintResult | null = null;

export function getHardwareFingerprint(): HardwareFingerprintResult {
  if (cachedFingerprint) return cachedFingerprint;

  const attributes: HardwareAttributes = {
    motherboard: detectMotherboardId(),
    cpu: detectCpuId(),
    disk: detectDiskId(),
    mac: detectPrimaryMac(),
    platform: `${process.platform}/${os.arch()}`,
    hostname: os.hostname(),
  };

  const canonical = [
    `MB=${attributes.motherboard}`,
    `CPU=${attributes.cpu}`,
    `DISK=${attributes.disk}`,
    `MAC=${attributes.mac}`,
    `PLAT=${attributes.platform}`,
  ].join('|');

  const fullHash = crypto.createHash('sha256').update(canonical).digest('hex').toUpperCase();
  const short12 = fullHash.slice(0, 12);
  const machineId = `OMNI-${short12.slice(0, 4)}-${short12.slice(4, 8)}-${short12.slice(8, 12)}`;
  const machineIdHash = crypto.createHash('sha256').update(machineId).digest('hex');

  cachedFingerprint = {
    machineId,
    machineIdHash,
    rawSeedHash: fullHash,
    attributes,
  };
  return cachedFingerprint;
}

function getMachineStorageKey(fp: HardwareFingerprintResult): Buffer {
  return crypto
    .createHash('sha256')
    .update(Buffer.concat([getMasterKeyMaterial(), Buffer.from(`:storage:${fp.rawSeedHash}:${fp.machineId}`)]))
    .digest();
}

function encryptLocalBlob(obj: unknown, fp: HardwareFingerprintResult): { encryptedBlob: string; blobHmac: string } {
  const key = getMachineStorageKey(fp);
  const iv = crypto.randomBytes(12);
  const cipher = crypto.createCipheriv('aes-256-gcm', key, iv);
  const plaintext = Buffer.from(JSON.stringify(obj), 'utf8');
  const encrypted = Buffer.concat([cipher.update(plaintext), cipher.final()]);
  const authTag = cipher.getAuthTag();
  const encryptedBlob = Buffer.concat([iv, authTag, encrypted]).toString('base64url');
  const blobHmac = crypto.createHmac('sha256', key).update(encryptedBlob).digest('hex');
  return { encryptedBlob, blobHmac };
}

function decryptLocalBlob<T>(encryptedBlob: string, blobHmac: string, fp: HardwareFingerprintResult): T | null {
  try {
    const key = getMachineStorageKey(fp);
    const expectedHmac = crypto.createHmac('sha256', key).update(encryptedBlob).digest('hex');
    const a = Buffer.from(blobHmac, 'hex');
    const b = Buffer.from(expectedHmac, 'hex');
    if (a.length !== b.length || !crypto.timingSafeEqual(a, b)) return null;

    const raw = Buffer.from(encryptedBlob, 'base64url');
    if (raw.length < 28) return null;
    const iv = raw.subarray(0, 12);
    const authTag = raw.subarray(12, 28);
    const ciphertext = raw.subarray(28);
    const decipher = crypto.createDecipheriv('aes-256-gcm', key, iv);
    decipher.setAuthTag(authTag);
    const decrypted = Buffer.concat([decipher.update(ciphertext), decipher.final()]);
    return JSON.parse(decrypted.toString('utf8')) as T;
  } catch {
    return null;
  }
}

export function normalizeModulesInput(input?: Partial<Record<LicenseModuleKey, boolean>> | null): LicenseModulesMap {
  if (!input || typeof input !== 'object') {
    return { ...ALL_LICENSE_MODULES };
  }
  const result: LicenseModulesMap = { ...ALL_LICENSE_MODULES };
  for (const key of Object.keys(ALL_LICENSE_MODULES) as LicenseModuleKey[]) {
    if (key in input) {
      result[key] = Boolean(input[key]);
    }
  }
  return result;
}

export function maskActivationCode(code: string): string {
  const clean = String(code || '').trim();
  if (clean.length <= 20) return clean;
  return `${clean.slice(0, 16)}...${clean.slice(-6)}`;
}

export function generateActivationCode(params: {
  machineId: string;
  licenseType: LicenseType;
  expiresAt?: string | null;
  durationDays?: number;
  modules?: Partial<LicenseModulesMap>;
  customerName?: string;
  notes?: string;
  loginUsername?: string;
  loginPassword?: string;
}): { activationCode: string; payload: LicensePayload } {
  const cleanMachineId = String(params.machineId || '').trim().toUpperCase();
  if (!cleanMachineId) {
    throw new Error('بصمة الجهاز مطلوبة لإصدار كود التفعيل');
  }
  if (cleanMachineId !== '*' && !/^OMNI-[A-F0-9]{4}-[A-F0-9]{4}-[A-F0-9]{4}$/.test(cleanMachineId)) {
    throw new Error('صيغة بصمة الجهاز غير صالحة (يجب أن تكون مثل OMNI-XXXX-XXXX-XXXX أو *)');
  }

  const now = new Date();
  let expiresAt: string | null = null;
  if (params.licenseType !== 'lifetime') {
    if (params.expiresAt && String(params.expiresAt).trim()) {
      const rawExp = String(params.expiresAt).trim();
      const parsed = /^\d{4}-\d{2}-\d{2}$/.test(rawExp)
        ? new Date(`${rawExp}T23:59:59.000Z`)
        : new Date(rawExp);
      if (Number.isNaN(parsed.getTime())) {
        throw new Error('تاريخ انتهاء الصلاحية غير صالح');
      }
      expiresAt = parsed.toISOString();
    } else {
      const defaultDays =
        params.durationDays && Number(params.durationDays) > 0
          ? Number(params.durationDays)
          : params.licenseType === 'demo'
            ? 30
            : params.licenseType === 'monthly'
              ? 30
              : 365;
      expiresAt = new Date(now.getTime() + defaultDays * 86400000).toISOString();
    }
  }

  const cleanUsername = params.loginUsername?.trim().replace(/\s+/g, '_') || '';
  const cleanPassword = params.loginPassword?.trim() || '';

  const payload: LicensePayload = {
    v: 1,
    licenseId: `LIC-${crypto.randomBytes(4).toString('hex').toUpperCase()}`,
    machineId: cleanMachineId,
    licenseType: params.licenseType,
    issuedAt: now.toISOString(),
    expiresAt,
    modules: normalizeModulesInput(params.modules),
    customerName: params.customerName?.trim() || '',
    notes: params.notes?.trim() || '',
    ...(cleanUsername ? { loginUsername: cleanUsername } : {}),
    ...(cleanPassword ? { loginPassword: cleanPassword } : {}),
    nonce: crypto.randomBytes(6).toString('hex'),
  };

  const payloadJson = JSON.stringify(payload);
  const sig = crypto.createHmac('sha256', getActivationSigningKey()).update(payloadJson).digest('hex');
  const envelope = Buffer.from(JSON.stringify({ payload, sig }), 'utf8');

  const encKey = getActivationEncryptionKey();
  const iv = crypto.randomBytes(12);
  const cipher = crypto.createCipheriv('aes-256-gcm', encKey, iv);
  const ciphertext = Buffer.concat([cipher.update(envelope), cipher.final()]);
  const authTag = cipher.getAuthTag();

  const body = Buffer.concat([iv, authTag, ciphertext]);
  const outerChecksum = crypto.createHmac('sha256', getActivationSigningKey()).update(body).digest().subarray(0, 8);
  const packed = Buffer.concat([body, outerChecksum]).toString('base64url');

  return {
    activationCode: `${CODE_PREFIX}${packed}`,
    payload,
  };
}

export function inspectActivationCode(activationCode: string): {
  validFormat: boolean;
  validSignature: boolean;
  payload?: LicensePayload;
  error?: string;
} {
  const clean = String(activationCode || '').trim();
  if (!clean.startsWith(CODE_PREFIX)) {
    return { validFormat: false, validSignature: false, error: 'صيغة كود التفعيل غير صحيحة (يجب أن يبدأ بـ OMNI-LIC1.)' };
  }
  try {
    const packed = Buffer.from(clean.slice(CODE_PREFIX.length), 'base64url');
    if (packed.length < 12 + 16 + 8 + 2) {
      return { validFormat: false, validSignature: false, error: 'كود التفعيل مبتور أو غير مكتمل' };
    }
    const body = packed.subarray(0, packed.length - 8);
    const checksum = packed.subarray(packed.length - 8);
    const expectedChecksum = crypto.createHmac('sha256', getActivationSigningKey()).update(body).digest().subarray(0, 8);
    if (!crypto.timingSafeEqual(checksum, expectedChecksum)) {
      return { validFormat: true, validSignature: false, error: 'فشل التحقق من التوقيع الرقمي (Checksum) لكود التفعيل' };
    }

    const iv = body.subarray(0, 12);
    const authTag = body.subarray(12, 28);
    const ciphertext = body.subarray(28);
    const decipher = crypto.createDecipheriv('aes-256-gcm', getActivationEncryptionKey(), iv);
    decipher.setAuthTag(authTag);
    const decrypted = Buffer.concat([decipher.update(ciphertext), decipher.final()]).toString('utf8');
    const parsed = JSON.parse(decrypted) as { payload: LicensePayload; sig: string };
    if (!parsed?.payload || !parsed?.sig) {
      return { validFormat: false, validSignature: false, error: 'بنية البيانات المشفرة غير صالحة' };
    }

    const expectedSig = crypto
      .createHmac('sha256', getActivationSigningKey())
      .update(JSON.stringify(parsed.payload))
      .digest('hex');
    const sigA = Buffer.from(parsed.sig, 'hex');
    const sigB = Buffer.from(expectedSig, 'hex');
    if (sigA.length !== sigB.length || !crypto.timingSafeEqual(sigA, sigB)) {
      return { validFormat: true, validSignature: false, error: 'التوقيع الداخلي للترخيص غير متطابق' };
    }

    return {
      validFormat: true,
      validSignature: true,
      payload: {
        ...parsed.payload,
        modules: normalizeModulesInput(parsed.payload.modules),
      },
    };
  } catch {
    return { validFormat: false, validSignature: false, error: 'تعذر فك تشفير كود التفعيل؛ تأكد من نسخ الكود كاملاً بدون نقص' };
  }
}

export function logLicenseEvent(params: {
  eventType: string;
  machineId?: string;
  codePreview?: string;
  licenseType?: string;
  status: 'success' | 'warning' | 'blocked' | 'error' | 'info';
  details: string;
  actorName?: string;
}): void {
  try {
    sqlite
      .prepare(
        `INSERT INTO license_logs
          (event_type, machine_id, code_preview, license_type, status, details, actor_name, created_at)
         VALUES (?, ?, ?, ?, ?, ?, ?, ?)`,
      )
      .run(
        params.eventType,
        params.machineId || getHardwareFingerprint().machineId,
        params.codePreview || '',
        params.licenseType || '',
        params.status,
        params.details,
        params.actorName || 'System',
        currentTimestamp(),
      );
  } catch {
    // ignore logging failure
  }
}

interface StoredLicenseEnvelope {
  payload: LicensePayload;
  activationCode: string;
  activatedBy: string;
  activatedAt: string;
}

function storeEncryptedLicense(
  envelope: StoredLicenseEnvelope,
  fp: HardwareFingerprintResult,
  nowMs = Date.now(),
): void {
  const { encryptedBlob, blobHmac } = encryptLocalBlob(envelope, fp);
  const existing = sqlite.prepare('SELECT id, max_seen_ms FROM system_licenses WHERE id = 1').get() as
    | { id: number; max_seen_ms: number }
    | undefined;
  const nextMaxSeen = Math.max(nowMs, Number(existing?.max_seen_ms || 0));
  const nowIso = new Date(nowMs).toISOString();

  if (existing) {
    sqlite
      .prepare(
        `UPDATE system_licenses
         SET license_id = ?, machine_id_hash = ?, license_type = ?, encrypted_blob = ?, blob_hmac = ?,
             last_verified_ms = ?, max_seen_ms = ?, activated_by = ?, activated_at = ?, updated_at = ?
         WHERE id = 1`,
      )
      .run(
        envelope.payload.licenseId,
        fp.machineIdHash,
        envelope.payload.licenseType,
        encryptedBlob,
        blobHmac,
        nowMs,
        nextMaxSeen,
        envelope.activatedBy,
        envelope.activatedAt,
        nowIso,
      );
  } else {
    sqlite
      .prepare(
        `INSERT INTO system_licenses
          (id, license_id, machine_id_hash, license_type, encrypted_blob, blob_hmac,
           last_verified_ms, max_seen_ms, activated_by, activated_at, updated_at)
         VALUES (1, ?, ?, ?, ?, ?, ?, ?, ?, ?, ?)`,
      )
      .run(
        envelope.payload.licenseId,
        fp.machineIdHash,
        envelope.payload.licenseType,
        encryptedBlob,
        blobHmac,
        nowMs,
        nextMaxSeen,
        envelope.activatedBy,
        envelope.activatedAt,
        nowIso,
      );
  }
}

export function ensureDefaultSystemLicense(): void {
  const fp = getHardwareFingerprint();
  const existing = sqlite.prepare('SELECT id FROM system_licenses WHERE id = 1').get();
  if (existing) return;

  const { activationCode, payload } = generateActivationCode({
    machineId: fp.machineId,
    licenseType: 'demo',
    durationDays: 30,
    modules: ALL_LICENSE_MODULES,
    customerName: 'نسخة تجريبية تلقائية (Demo - 30 يوم)',
    notes: 'تم إنشاء الترخيص التجريبي المبدئي تلقائياً ومرتبط ببصمة هذا الجهاز',
  });

  storeEncryptedLicense(
    {
      payload,
      activationCode,
      activatedBy: 'التهيئة التلقائية للنظام',
      activatedAt: payload.issuedAt,
    },
    fp,
  );

  logLicenseEvent({
    eventType: 'seed_demo',
    machineId: fp.machineId,
    codePreview: maskActivationCode(activationCode),
    licenseType: 'demo',
    status: 'success',
    details: `تهيئة ترخيص تجريبي مبدئي (30 يوم) مرتبط ببصمة الجهاز ${fp.machineId}`,
    actorName: 'System',
  });
}

let lastTamperLogMs = 0;

export function getSystemLicenseStatus(isDeveloperBypass = false): SystemLicenseStatus {
  const fp = getHardwareFingerprint();
  const row = sqlite.prepare('SELECT * FROM system_licenses WHERE id = 1').get() as
    | {
        id: number;
        license_id: string;
        machine_id_hash: string;
        license_type: LicenseType;
        encrypted_blob: string;
        blob_hmac: string;
        last_verified_ms: number;
        max_seen_ms: number;
        activated_by: string;
        activated_at: string;
        updated_at: string;
      }
    | undefined;

  const sanitizeActorForClient = (rawActor: string | undefined): string => {
    const val = String(rawActor || '').trim();
    if (!val) return '';
    if (isDeveloperBypass) return val;
    if (/developer|مطور/i.test(val)) return 'تفعيل رسمي معتمد';
    const isDevUser = sqlite
      .prepare("SELECT 1 FROM users WHERE role = 'developer' AND (lower(name) = lower(?) OR lower(username) = lower(?)) LIMIT 1")
      .get(val, val);
    return isDevUser ? 'تفعيل رسمي معتمد' : val;
  };

  const baseInvalid = (partial: Partial<SystemLicenseStatus>): SystemLicenseStatus => ({
    machineId: fp.machineId,
    hardwareAttributes: fp.attributes,
    licenseId: row?.license_id || 'NONE',
    licenseType: (row?.license_type as LicenseType) || 'demo',
    valid: false,
    expired: false,
    expiringSoon: false,
    clockTampered: false,
    machineMismatch: false,
    tamperedStorage: false,
    issuedAt: '',
    expiresAt: null,
    daysRemaining: null,
    hoursRemaining: null,
    customerName: '',
    notes: '',
    activatedBy: sanitizeActorForClient(row?.activated_by),
    activatedAt: row?.activated_at || '',
    lastVerifiedAt: row ? new Date(row.last_verified_ms || Date.now()).toISOString() : '',
    modules: {
      pos: false,
      inventories: false,
      warehouses: false,
      purchasing: false,
      clinical: false,
      accounting: false,
      hr: false,
      reports: false,
      enterprise: false,
    },
    blockReason: 'لا يوجد ترخيص صالح مفعّل على هذا الجهاز.',
    warningMessage: '',
    licensingContactPhone: LICENSING_CONTACT_PHONE,
    licensingWhatsappUrl: buildLicensingWhatsappUrl(fp.machineId),
    ...(isDeveloperBypass ? { bypassActive: true } : {}),
    ...partial,
  });

  if (!row) {
    return baseInvalid({
      blockReason: 'لم يتم تفعيل أي ترخيص لهذا الجهاز بعد. يرجى نسخ بصمة الجهاز وإدخال كود التفعيل.',
    });
  }

  const nowMs = Date.now();
  const decrypted = decryptLocalBlob<StoredLicenseEnvelope>(row.encrypted_blob, row.blob_hmac, fp);
  if (!decrypted || !decrypted.payload) {
    return baseInvalid({
      tamperedStorage: true,
      machineMismatch: row.machine_id_hash !== fp.machineIdHash,
      blockReason:
        row.machine_id_hash !== fp.machineIdHash
          ? 'تم نقل قاعدة البيانات إلى جهاز مختلف! بصمة الجهاز الحالي لا تطابق بصمة الجهاز المرخص.'
          : 'تم اكتشاف تعديل غير مصرح به في سجل الترخيص المحلي المشفر.',
    });
  }

  const { payload } = decrypted;
  const machineMatches = payload.machineId === '*' || payload.machineId === fp.machineId;
  if (!machineMatches) {
    return baseInvalid({
      licenseId: payload.licenseId,
      licenseType: payload.licenseType,
      issuedAt: payload.issuedAt,
      expiresAt: payload.expiresAt,
      customerName: payload.customerName || '',
      notes: payload.notes || '',
      machineMismatch: true,
      blockReason: `بصمة الجهاز الحالي (${fp.machineId}) لا تطابق بصمة الجهاز المسجلة داخل الترخيص (${payload.machineId}).`,
    });
  }

  const maxSeenMs = Number(row.max_seen_ms || 0);
  const clockTampered = maxSeenMs > 0 && nowMs < maxSeenMs - CLOCK_BACKWARD_TOLERANCE_MS;
  if (clockTampered) {
    if (nowMs - lastTamperLogMs > 60_000) {
      lastTamperLogMs = nowMs;
      logLicenseEvent({
        eventType: 'clock_tamper_detected',
        machineId: fp.machineId,
        codePreview: maskActivationCode(decrypted.activationCode),
        licenseType: payload.licenseType,
        status: 'blocked',
        details: `تم رصد تأخير ساعة النظام (${new Date(nowMs).toISOString()} مقارنة بآخر توقيت موثق ${new Date(maxSeenMs).toISOString()})`,
        actorName: 'SecurityGuard',
      });
    }
    return baseInvalid({
      licenseId: payload.licenseId,
      licenseType: payload.licenseType,
      issuedAt: payload.issuedAt,
      expiresAt: payload.expiresAt,
      customerName: payload.customerName || '',
      notes: payload.notes || '',
      clockTampered: true,
      modules: normalizeModulesInput(payload.modules),
      blockReason:
        'تم اكتشاف تلاعب بتوقيت وتاريخ نظام التشغيل (Clock Tampering)! يرجى إعادة ضبط ساعة الجهاز الصحيحة أو إدخال كود تفعيل جديد من المطور.',
    });
  }

  // Update monotonic clock watermark periodically
  if (nowMs > maxSeenMs + WATERMARK_UPDATE_INTERVAL_MS) {
    try {
      sqlite
        .prepare('UPDATE system_licenses SET last_verified_ms = ?, max_seen_ms = ?, updated_at = ? WHERE id = 1')
        .run(nowMs, nowMs, new Date(nowMs).toISOString());
    } catch {
      // ignore if read-only lock briefly
    }
  }

  let expired = false;
  let daysRemaining: number | null = null;
  let hoursRemaining: number | null = null;
  if (payload.licenseType !== 'lifetime' && payload.expiresAt) {
    const expMs = new Date(payload.expiresAt).getTime();
    if (!Number.isNaN(expMs)) {
      const diffMs = expMs - nowMs;
      expired = diffMs <= 0;
      daysRemaining = Math.max(0, Math.floor(diffMs / 86400000));
      hoursRemaining = Math.max(0, Math.floor((diffMs % 86400000) / 3600000));
    }
  }

  if (expired) {
    return baseInvalid({
      licenseId: payload.licenseId,
      licenseType: payload.licenseType,
      issuedAt: payload.issuedAt,
      expiresAt: payload.expiresAt,
      daysRemaining: 0,
      hoursRemaining: 0,
      customerName: payload.customerName || '',
      notes: payload.notes || '',
      expired: true,
      modules: normalizeModulesInput(payload.modules),
      blockReason: `انتهت صلاحية ترخيص النظام (${payload.licenseId}) بتاريخ ${String(payload.expiresAt).slice(0, 16).replace('T', ' ')}. يرجى إدخال كود تفعيل جديد.`,
    });
  }

  const expiringSoon =
    payload.licenseType !== 'lifetime' &&
    daysRemaining !== null &&
    daysRemaining <= LICENSING_PRE_EXPIRY_DAYS;

  const formattedExp = payload.expiresAt
    ? String(payload.expiresAt).slice(0, 16).replace('T', ' ')
    : '';
  const warningMessage = expiringSoon
    ? `تنبيه هام من الخادم: يتبقى ${daysRemaining === 0 ? `${hoursRemaining ?? 0} ساعة فقط (ينتهي اليوم)` : `${daysRemaining} ${daysRemaining === 1 ? 'يوم' : 'أيام'} و ${hoursRemaining ?? 0} ساعة`} على انتهاء ترخيص النظام (${formattedExp}). يرجى المسارعة بالتواصل مع مسؤول التراخيص (${LICENSING_CONTACT_PHONE}) لتجديد الترخيص قبل توقف النظام.`
    : '';

  return {
    machineId: fp.machineId,
    hardwareAttributes: fp.attributes,
    licenseId: payload.licenseId,
    licenseType: payload.licenseType,
    valid: true,
    expired: false,
    expiringSoon,
    clockTampered: false,
    machineMismatch: false,
    tamperedStorage: false,
    issuedAt: payload.issuedAt,
    expiresAt: payload.expiresAt,
    daysRemaining,
    hoursRemaining,
    customerName: payload.customerName || '',
    notes: payload.notes || '',
    activatedBy: sanitizeActorForClient(row.activated_by),
    activatedAt: row.activated_at,
    lastVerifiedAt: new Date(nowMs).toISOString(),
    modules: normalizeModulesInput(payload.modules),
    blockReason: '',
    warningMessage,
    licensingContactPhone: LICENSING_CONTACT_PHONE,
    licensingWhatsappUrl: buildLicensingWhatsappUrl(fp.machineId, payload.customerName),
    ...(isDeveloperBypass ? { bypassActive: true } : {}),
  };
}

export function activateSystemLicense(activationCode: string, actorName: string): {
  ok: boolean;
  status: SystemLicenseStatus;
  payload?: LicensePayload;
  error?: string;
} {
  const fp = getHardwareFingerprint();
  const preview = maskActivationCode(activationCode);
  const inspected = inspectActivationCode(activationCode);
  if (!inspected.validFormat || !inspected.validSignature || !inspected.payload) {
    const msg = inspected.error || 'كود التفعيل غير صالح';
    logLicenseEvent({
      eventType: 'activate_failed',
      machineId: fp.machineId,
      codePreview: preview,
      status: 'error',
      details: msg,
      actorName,
    });
    return { ok: false, status: getSystemLicenseStatus(), error: msg };
  }

  const payload = inspected.payload;
  if (payload.machineId !== '*' && payload.machineId !== fp.machineId) {
    const msg = `رفض التفعيل: الكود مخصص لجهاز بصمته (${payload.machineId}) ولا يطابق بصمة هذا الجهاز (${fp.machineId})`;
    logLicenseEvent({
      eventType: 'machine_mismatch',
      machineId: fp.machineId,
      codePreview: preview,
      licenseType: payload.licenseType,
      status: 'blocked',
      details: msg,
      actorName,
    });
    return { ok: false, status: getSystemLicenseStatus(), error: msg };
  }

  const nowMs = Date.now();
  if (payload.licenseType !== 'lifetime' && payload.expiresAt) {
    const expMs = new Date(payload.expiresAt).getTime();
    if (Number.isNaN(expMs) || expMs <= nowMs) {
      const msg = `كود التفعيل منتهي الصلاحية (${payload.expiresAt})`;
      logLicenseEvent({
        eventType: 'expired',
        machineId: fp.machineId,
        codePreview: preview,
        licenseType: payload.licenseType,
        status: 'blocked',
        details: msg,
        actorName,
      });
      return { ok: false, status: getSystemLicenseStatus(), error: msg };
    }
  }

  // Check monotonic clock watermark unless issuedAt is newer than max_seen_ms (freshly generated after clock correction)
  const existingRow = sqlite.prepare('SELECT max_seen_ms FROM system_licenses WHERE id = 1').get() as
    | { max_seen_ms: number }
    | undefined;
  const maxSeenMs = Number(existingRow?.max_seen_ms || 0);
  const issuedMs = new Date(payload.issuedAt).getTime();
  if (maxSeenMs > 0 && nowMs < maxSeenMs - CLOCK_BACKWARD_TOLERANCE_MS && issuedMs < maxSeenMs) {
    const msg = 'تعذر التفعيل: ساعة نظام التشغيل متأخرة عن آخر وقت موثق. اضبط ساعة الجهاز أولاً.';
    logLicenseEvent({
      eventType: 'clock_tamper_detected',
      machineId: fp.machineId,
      codePreview: preview,
      licenseType: payload.licenseType,
      status: 'blocked',
      details: msg,
      actorName,
    });
    return { ok: false, status: getSystemLicenseStatus(), error: msg };
  }

  // Save encrypted machine-bound license
  const { encryptedBlob, blobHmac } = encryptLocalBlob(
    {
      payload,
      activationCode: String(activationCode).trim(),
      activatedBy: actorName,
      activatedAt: currentTimestamp(),
    },
    fp,
  );
  const nextMaxSeen = Math.max(nowMs, issuedMs || nowMs);
  const nowIso = new Date(nowMs).toISOString();

  if (existingRow) {
    sqlite
      .prepare(
        `UPDATE system_licenses
         SET license_id = ?, machine_id_hash = ?, license_type = ?, encrypted_blob = ?, blob_hmac = ?,
             last_verified_ms = ?, max_seen_ms = ?, activated_by = ?, activated_at = ?, updated_at = ?
         WHERE id = 1`,
      )
      .run(
        payload.licenseId,
        fp.machineIdHash,
        payload.licenseType,
        encryptedBlob,
        blobHmac,
        nowMs,
        nextMaxSeen,
        actorName,
        currentTimestamp(),
        nowIso,
      );
  } else {
    sqlite
      .prepare(
        `INSERT INTO system_licenses
          (id, license_id, machine_id_hash, license_type, encrypted_blob, blob_hmac,
           last_verified_ms, max_seen_ms, activated_by, activated_at, updated_at)
         VALUES (1, ?, ?, ?, ?, ?, ?, ?, ?, ?, ?)`,
      )
      .run(
        payload.licenseId,
        fp.machineIdHash,
        payload.licenseType,
        encryptedBlob,
        blobHmac,
        nowMs,
        nextMaxSeen,
        actorName,
        currentTimestamp(),
        nowIso,
      );
  }

  logLicenseEvent({
    eventType: 'activate_success',
    machineId: fp.machineId,
    codePreview: preview,
    licenseType: payload.licenseType,
    status: 'success',
    details: `تم تفعيل الترخيص ${payload.licenseId} (${payload.licenseType}) بنجاح لـ ${payload.customerName || fp.machineId}`,
    actorName,
  });

  logPlatformAudit({
    actorId: 0,
    actorName,
    action: 'activate_system_license',
    targetType: 'license',
    targetId: 1,
    details: `تفعيل ترخيص النظام ${payload.licenseId} (${payload.licenseType}) على الجهاز ${fp.machineId}`,
  });

  return { ok: true, status: getSystemLicenseStatus(), payload };
}

export function performDeveloperLicenseEmergencyAction(
  action: 'reset_clock' | 'seed_demo' | 'revoke',
  actorName: string,
): SystemLicenseStatus {
  const fp = getHardwareFingerprint();
  const nowMs = Date.now();

  if (action === 'revoke') {
    sqlite.prepare('DELETE FROM system_licenses WHERE id = 1').run();
    logLicenseEvent({
      eventType: 'revoke',
      machineId: fp.machineId,
      status: 'warning',
      details: 'تم إيقاف/سحب الترخيص المحلي يدوياً بواسطة مطور النظام',
      actorName,
    });
    return getSystemLicenseStatus(true);
  }

  if (action === 'seed_demo') {
    sqlite.prepare('DELETE FROM system_licenses WHERE id = 1').run();
    ensureDefaultSystemLicense();
    logLicenseEvent({
      eventType: 'developer_bypass',
      machineId: fp.machineId,
      licenseType: 'demo',
      status: 'success',
      details: 'إعادة تفعيل رخصة تجريبية (30 يوم) بواسطة مطور النظام',
      actorName,
    });
    return getSystemLicenseStatus(true);
  }

  // reset_clock
  const row = sqlite.prepare('SELECT id FROM system_licenses WHERE id = 1').get();
  if (row) {
    sqlite
      .prepare('UPDATE system_licenses SET last_verified_ms = ?, max_seen_ms = ?, updated_at = ? WHERE id = 1')
      .run(nowMs, nowMs, new Date(nowMs).toISOString());
    logLicenseEvent({
      eventType: 'developer_bypass',
      machineId: fp.machineId,
      status: 'success',
      details: 'إعادة ضبط ساعة التحقق المرجعية (Clock Watermark Reset) بواسطة مطور النظام',
      actorName,
    });
  }
  return getSystemLicenseStatus(true);
}

export function getLicenseLogs(limit = 60, includeDeveloperEvents = false): LicenseLogRecord[] {
  if (includeDeveloperEvents) {
    return sqlite
      .prepare('SELECT * FROM license_logs ORDER BY id DESC LIMIT ?')
      .all(limit) as unknown as LicenseLogRecord[];
  }
  return sqlite
    .prepare(
      `SELECT * FROM license_logs
       WHERE event_type NOT IN ('developer_generate', 'developer_bypass', 'revoke')
         AND details NOT LIKE '%بواسطة المطور%'
         AND details NOT LIKE '%بواسطة مطور%'
         AND lower(actor_name) NOT LIKE '%developer%'
         AND actor_name NOT LIKE '%مطور%'
         AND actor_name NOT IN (SELECT name FROM users WHERE role = 'developer')
       ORDER BY id DESC LIMIT ?`,
    )
    .all(limit) as unknown as LicenseLogRecord[];
}

export function resolveModuleForApiPath(apiPath: string): LicenseModuleKey | null {
  const p = apiPath.toLowerCase();
  if (p.startsWith('/api/bill') || p.startsWith('/api/shifts') || p.startsWith('/api/sold') || p.startsWith('/api/sales-returns')) {
    return 'pos';
  }
  if (
    p.startsWith('/api/inventories') ||
    p.startsWith('/api/categories') ||
    p.startsWith('/api/batches') ||
    p.startsWith('/api/barcodes')
  ) {
    return 'inventories';
  }
  if (
    p.startsWith('/api/warehouses') ||
    p.startsWith('/api/transfers') ||
    p.startsWith('/api/stock-counts') ||
    p.startsWith('/api/stock-movements')
  ) {
    return 'warehouses';
  }
  if (p.startsWith('/api/suppliers') || p.startsWith('/api/purchases') || p.startsWith('/api/purchase-returns')) {
    return 'purchasing';
  }
  if (
    p.startsWith('/api/customers') ||
    p.startsWith('/api/doctors') ||
    p.startsWith('/api/prescriptions') ||
    p.startsWith('/api/clinical') ||
    p.startsWith('/api/controlled-logs')
  ) {
    return 'clinical';
  }
  if (p.startsWith('/api/accounting')) {
    return 'accounting';
  }
  if (p.startsWith('/api/hr')) {
    return 'hr';
  }
  if (p.startsWith('/api/reports') || p.startsWith('/api/analytics')) {
    return 'reports';
  }
  if (
    p.startsWith('/api/insurance') ||
    p.startsWith('/api/supply-chain') ||
    p.startsWith('/api/branches') ||
    p.startsWith('/api/promotions') ||
    p.startsWith('/api/loyalty') ||
    p.startsWith('/api/system-evaluation') ||
    p.startsWith('/api/integrations')
  ) {
    return 'enterprise';
  }
  return null;
}
