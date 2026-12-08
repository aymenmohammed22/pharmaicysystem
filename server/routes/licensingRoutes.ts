import crypto from 'node:crypto';
import type { Express, Request, Response } from 'express';
import {
  DEFAULT_PERMISSIONS_BY_ROLE,
  currentTimestamp,
  findUsersForLogin,
  getSiteSettings,
  hashPassword,
  rowToUser,
  sessions,
  sqlite,
  verifyPassword,
  type UserRecord,
} from '../db.ts';
import {
  activateSystemLicense,
  ALL_LICENSE_MODULES,
  generateActivationCode,
  getHardwareFingerprint,
  getLicenseLogs,
  getSystemLicenseStatus,
  inspectActivationCode,
  LICENSE_MODULE_LABELS,
  LICENSING_CONTACT_PHONE,
  logLicenseEvent,
  maskActivationCode,
  normalizeModulesInput,
  performDeveloperLicenseEmergencyAction,
  type LicenseModuleKey,
  type LicensePayload,
  type LicenseType,
} from '../licensing.ts';
import {
  COOKIE_NAME,
  findUserById,
  getSession,
  requireAuth,
  sanitizeUser,
  type AuthedRequest,
} from '../middleware.ts';

function resolveClientAccountForActivation(payload: LicensePayload): {
  user: UserRecord | null;
  passwordDisplay: string;
  passwordKnown: boolean;
} {
  const reqUsername = String(payload.loginUsername || '').trim().replace(/\s+/g, '_');
  const reqPassword = String(payload.loginPassword || '').trim();

  if (reqUsername) {
    const row = sqlite
      .prepare("SELECT * FROM users WHERE lower(username) = lower(?) AND role != 'developer' LIMIT 1")
      .get(reqUsername) as Record<string, unknown> | undefined;
    if (row) {
      let resolvedUser = rowToUser(row);
      if (reqPassword) {
        sqlite.prepare('UPDATE users SET password_hash = ?, is_active = 1 WHERE id = ?').run(hashPassword(reqPassword), resolvedUser.id);
        resolvedUser = findUserById(resolvedUser.id) || resolvedUser;
        return { user: resolvedUser, passwordDisplay: reqPassword, passwordKnown: true };
      }
      if (verifyPassword('admin', resolvedUser.passwordHash)) {
        return { user: resolvedUser, passwordDisplay: 'admin', passwordKnown: true };
      }
      return { user: resolvedUser, passwordDisplay: 'كلمة المرور المسجلة مسبقاً لهذا الحساب', passwordKnown: false };
    }

    const passwordToUse = reqPassword || 'admin';
    const displayName = payload.customerName?.trim() || `إدارة ${reqUsername}`;
    const email = `${reqUsername.toLowerCase()}@pharmacy.local`;
    const date = currentTimestamp();
    const info = sqlite
      .prepare(
        `INSERT INTO users (email, username, password_hash, name, role, is_active, permissions, pic, number, pharmacy_id, date)
         VALUES (?, ?, ?, ?, 'admin', 1, ?, 'png.png', '', 1, ?)`,
      )
      .run(
        email,
        reqUsername,
        hashPassword(passwordToUse),
        displayName,
        JSON.stringify(DEFAULT_PERMISSIONS_BY_ROLE.admin),
        date,
      );
    const created = findUserById(Number(info.lastInsertRowid));
    return { user: created, passwordDisplay: passwordToUse, passwordKnown: true };
  }

  const row = sqlite
    .prepare(
      `SELECT * FROM users
       WHERE is_active = 1 AND role != 'developer'
       ORDER BY CASE WHEN pharmacy_id = 1 THEN 0 ELSE 1 END,
                CASE role WHEN 'admin' THEN 0 WHEN 'pharmacy_owner' THEN 1 WHEN 'pharmacy_manager' THEN 2 ELSE 3 END,
                id ASC
       LIMIT 1`,
    )
    .get() as Record<string, unknown> | undefined;
  if (!row) {
    return { user: null, passwordDisplay: '', passwordKnown: false };
  }
  const matched = rowToUser(row);
  const isDefaultAdminPass = verifyPassword('admin', matched.passwordHash);
  return {
    user: matched,
    passwordDisplay: isDefaultAdminPass ? 'admin' : 'كلمة المرور الخاصة بحساب الإدارة المسجل',
    passwordKnown: isDefaultAdminPass,
  };
}

export function registerLicensingRoutes(app: Express): void {
  // Public safe machine info for blocked/login screen
  app.get('/api/license/machine-info', (_req: Request, res: Response) => {
    const status = getSystemLicenseStatus(false);
    return res.json({
      machineId: status.machineId,
      valid: status.valid,
      expired: status.expired,
      expiringSoon: status.expiringSoon,
      clockTampered: status.clockTampered,
      machineMismatch: status.machineMismatch,
      licenseType: status.licenseType,
      expiresAt: status.expiresAt,
      daysRemaining: status.daysRemaining,
      hoursRemaining: status.hoursRemaining,
      blockReason: status.blockReason,
      warningMessage: status.warningMessage,
      licensingContactPhone: status.licensingContactPhone,
      licensingWhatsappUrl: status.licensingWhatsappUrl,
    });
  });

  // Full System License status & logs (authenticated users)
  app.get('/api/license/status', requireAuth, (req: Request, res: Response) => {
    const { user } = (req as AuthedRequest).auth;
    const isDev = user.role === 'developer';
    const status = getSystemLicenseStatus(isDev);
    const canSeeLogs =
      isDev ||
      user.role === 'admin' ||
      user.role === 'pharmacy_owner' ||
      user.role === 'pharmacy_manager' ||
      Boolean(user.permissions.manageSiteSettings) ||
      Boolean(user.permissions.viewAuditLog);

    return res.json({
      status,
      moduleDefinitions: LICENSE_MODULE_LABELS,
      logs: canSeeLogs ? getLicenseLogs(80, isDev) : [],
    });
  });

  // Activate Encrypted License Code:
  // Supports zero-credential activation directly via valid developer-signed encrypted code (auto-recognizes payload & logs client in with welcome data)
  app.post('/api/license/activate', (req: Request, res: Response) => {
    const activationCode = String(req.body?.activationCode ?? '').trim();
    if (!activationCode) {
      return res.status(400).json({ error: 'يرجى لصق كود التفعيل المشفر المستلم من المطور' });
    }

    let actorName = 'تفعيل تلقائي بالكود المشفر';
    let isDev = false;
    const sessionFound = getSession(req);
    let loggedInUser: UserRecord | null = null;

    if (sessionFound) {
      const sessionUser = findUserById(sessionFound.session.userId);
      if (sessionUser && (sessionUser.role === 'developer' || sessionUser.isActive)) {
        const canActivate =
          sessionUser.role === 'developer' ||
          sessionUser.role === 'admin' ||
          sessionUser.role === 'pharmacy_owner' ||
          sessionUser.role === 'pharmacy_manager' ||
          Boolean(sessionUser.permissions.manageSiteSettings);
        if (!canActivate) {
          return res.status(403).json({ error: 'تفعيل النظام مقتصر على المدير العام أو مالك الصيدلية أو مطور النظام' });
        }
        loggedInUser = sessionUser;
        isDev = sessionUser.role === 'developer';
        actorName = sessionUser.name;
      }
    } else {
      // Optional non-developer credentials if provided, otherwise cryptographic activation code itself is the authorization proof
      const identifier = String(req.body?.identifier ?? '').trim();
      const password = String(req.body?.password ?? '');
      if (identifier && password) {
        const candidates = findUsersForLogin(identifier);
        const matched = candidates.find((c) => verifyPassword(password, c.passwordHash)) ?? null;
        if (matched && matched.isActive && matched.role !== 'developer') {
          actorName = matched.name;
        }
      }
    }

    const result = activateSystemLicense(activationCode, actorName);
    if (!result.ok || !result.payload) {
      return res.status(400).json({
        error: result.error || 'فشل فك تشفير كود التفعيل أو التحقق منه',
        status: isDev ? getSystemLicenseStatus(true) : result.status,
      });
    }

    const payload = result.payload;
    const status = isDev ? getSystemLicenseStatus(true) : result.status;
    const resolvedAccount = resolveClientAccountForActivation(payload);

    let authToken: string | undefined;
    let authUser = loggedInUser ? sanitizeUser(loggedInUser) : null;
    const targetUser = resolvedAccount.user;

    // When activating from unauthenticated login screen, establish an active client session automatically
    if (!sessionFound && targetUser) {
      const sid = crypto.randomBytes(24).toString('hex');
      sessions.set(sid, { userId: targetUser.id, bill: [] });
      const isHttps = req.secure || req.headers['x-forwarded-proto'] === 'https';
      res.cookie(COOKIE_NAME, sid, {
        httpOnly: true,
        sameSite: isHttps ? 'none' : 'lax',
        secure: isHttps,
        path: '/',
        maxAge: 7 * 24 * 60 * 60 * 1000,
      });
      authToken = sid;
      authUser = sanitizeUser(targetUser);
    }

    const pharmId = targetUser?.pharmacy_id || loggedInUser?.pharmacy_id || 1;
    const site = getSiteSettings(pharmId);

    const welcomeInfo = {
      customerName: payload.customerName || site.name,
      licenseId: payload.licenseId,
      licenseType: payload.licenseType,
      machineId: status.machineId,
      issuedAt: payload.issuedAt,
      expiresAt: payload.expiresAt,
      daysRemaining: status.daysRemaining,
      hoursRemaining: status.hoursRemaining,
      username: targetUser?.username || '',
      email: targetUser?.email || '',
      accountName: targetUser?.name || '',
      passwordDisplay: resolvedAccount.passwordDisplay,
      passwordKnown: resolvedAccount.passwordKnown,
      licensingContactPhone: LICENSING_CONTACT_PHONE,
      licensingWhatsappUrl: status.licensingWhatsappUrl,
    };

    return res.json({
      ok: true,
      message: 'تم قراءة كود التفعيل المشفر وتفعيله بنجاح وربطه ببصمة هذا الجهاز.',
      status,
      welcomeInfo,
      ...(authToken ? { token: authToken } : {}),
      ...(authUser ? { user: authUser, site, bill: [] } : {}),
      logs: sessionFound ? getLicenseLogs(80, isDev) : [],
    });
  });

  // Developer-Only Middleware Guard
  const requireDeveloper = (req: Request, res: Response, next: () => void) => {
    const auth = (req as AuthedRequest).auth;
    if (!auth || !auth.user || auth.user.role !== 'developer') {
      return res.status(403).json({ error: 'صلاحية محظورة: هذه الأداة مخصصة لمطور النظام (Developer) فقط' });
    }
    next();
  };

  // Developer License Generator Utility
  app.post('/api/developer/licenses/generate', requireAuth, requireDeveloper, (req: Request, res: Response) => {
    const { user } = (req as AuthedRequest).auth;
    const fp = getHardwareFingerprint();
    const allowAnyMachine = Boolean(req.body?.allowAnyMachine);
    const rawMachineId = allowAnyMachine
      ? '*'
      : String(req.body?.machineId ?? fp.machineId).trim().toUpperCase();
    const licenseType = (['demo', 'monthly', 'annual', 'lifetime'].includes(String(req.body?.licenseType))
      ? String(req.body.licenseType)
      : 'annual') as LicenseType;
    const expiresAt = req.body?.expiresAt ? String(req.body.expiresAt).trim() : undefined;
    const durationDays = req.body?.durationDays !== undefined ? Number(req.body.durationDays) : undefined;
    const modules = normalizeModulesInput(req.body?.modules as Partial<Record<LicenseModuleKey, boolean>>);
    const customerName = req.body?.customerName ? String(req.body.customerName).trim() : '';
    const notes = req.body?.notes ? String(req.body.notes).trim() : '';
    const loginUsername = req.body?.loginUsername ? String(req.body.loginUsername).trim() : '';
    const loginPassword = req.body?.loginPassword ? String(req.body.loginPassword).trim() : '';

    try {
      const generated = generateActivationCode({
        machineId: rawMachineId,
        licenseType,
        expiresAt,
        durationDays,
        modules,
        customerName,
        notes,
        loginUsername,
        loginPassword,
      });

      logLicenseEvent({
        eventType: 'developer_generate',
        machineId: rawMachineId,
        codePreview: maskActivationCode(generated.activationCode),
        licenseType,
        status: 'info',
        details: `إصدار كود تفعيل مشفر (${generated.payload.licenseId}) للجهاز ${rawMachineId} بواسطة المطور`,
        actorName: user.name,
      });

      return res.json({
        ok: true,
        activationCode: generated.activationCode,
        payload: generated.payload,
        logs: getLicenseLogs(80, true),
      });
    } catch (err) {
      return res.status(400).json({ error: err instanceof Error ? err.message : 'تعذر توليد كود التفعيل' });
    }
  });

  // Developer Direct Generate + Activate on current machine (1-click test / deployment)
  app.post('/api/developer/licenses/apply-direct', requireAuth, requireDeveloper, (req: Request, res: Response) => {
    const { user } = (req as AuthedRequest).auth;
    const fp = getHardwareFingerprint();
    const licenseType = (['demo', 'monthly', 'annual', 'lifetime'].includes(String(req.body?.licenseType))
      ? String(req.body.licenseType)
      : 'annual') as LicenseType;
    const expiresAt = req.body?.expiresAt ? String(req.body.expiresAt).trim() : undefined;
    const durationDays = req.body?.durationDays !== undefined ? Number(req.body.durationDays) : undefined;
    const modules = normalizeModulesInput(
      (req.body?.modules as Partial<Record<LicenseModuleKey, boolean>>) || ALL_LICENSE_MODULES,
    );
    const customerName = req.body?.customerName ? String(req.body.customerName).trim() : 'تفعيل مباشر من المطور';
    const notes = req.body?.notes ? String(req.body.notes).trim() : '';
    const loginUsername = req.body?.loginUsername ? String(req.body.loginUsername).trim() : '';
    const loginPassword = req.body?.loginPassword ? String(req.body.loginPassword).trim() : '';

    try {
      const generated = generateActivationCode({
        machineId: fp.machineId,
        licenseType,
        expiresAt,
        durationDays,
        modules,
        customerName,
        notes,
        loginUsername,
        loginPassword,
      });
      const act = activateSystemLicense(generated.activationCode, user.name);
      if (!act.ok) {
        return res.status(400).json({ error: act.error || 'تعذر تفعيل الرخصة المولدة' });
      }
      return res.json({
        ok: true,
        activationCode: generated.activationCode,
        payload: generated.payload,
        status: getSystemLicenseStatus(true),
        logs: getLicenseLogs(80, true),
      });
    } catch (err) {
      return res.status(400).json({ error: err instanceof Error ? err.message : 'تعذر إصدار وتفعيل الترخيص' });
    }
  });

  // Developer Code Inspector (decrypts and displays payload without activating)
  app.post('/api/developer/licenses/verify-preview', requireAuth, requireDeveloper, (req: Request, res: Response) => {
    const activationCode = String(req.body?.activationCode ?? '').trim();
    if (!activationCode) {
      return res.status(400).json({ error: 'يرجى لصق كود التفعيل لفحصه' });
    }
    const result = inspectActivationCode(activationCode);
    const currentMachineId = getHardwareFingerprint().machineId;
    const machineMatches =
      Boolean(result.payload) &&
      (result.payload!.machineId === '*' || result.payload!.machineId === currentMachineId);
    return res.json({
      ...result,
      currentMachineId,
      machineMatches,
    });
  });

  // Developer Emergency Override Actions (reset clock tamper / seed demo / revoke)
  app.post('/api/developer/licenses/emergency-action', requireAuth, requireDeveloper, (req: Request, res: Response) => {
    const { user } = (req as AuthedRequest).auth;
    const action = String(req.body?.action ?? '');
    if (!['reset_clock', 'seed_demo', 'revoke'].includes(action)) {
      return res.status(400).json({ error: 'إجراء الطوارئ غير معروف' });
    }
    const status = performDeveloperLicenseEmergencyAction(
      action as 'reset_clock' | 'seed_demo' | 'revoke',
      user.name,
    );
    return res.json({
      ok: true,
      status,
      logs: getLicenseLogs(80, true),
    });
  });
}
