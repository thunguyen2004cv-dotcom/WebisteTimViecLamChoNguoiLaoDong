/* ==========================================================================
   SERVER.JS — BACKEND NODE.JS + EXPRESS + MONGODB (vieclamviet_db)
   Kết nối trực tiếp tới MongoDB: mongodb://127.0.0.1:27017/vieclamviet_db
   Tích hợp Gửi mã OTP Gmail THẬT (Nodemailer SMTP) & Google OAuth 2.0 THẬT
   ========================================================================== */

const fs = require('fs');
const path = require('path');
const crypto = require('crypto');
const express = require('express');
const mongoose = require('mongoose');
const cors = require('cors');
const nodemailer = require('nodemailer');
const { getMasterSeedData } = require('./db/seedData');
const { MODELS, COLLECTION_KEYS } = require('./models/collections');

/* ==========================================================================
   NẠP & LƯU CẤU HÌNH .ENV CHO GMAIL SMTP (APP PASSWORD) & GOOGLE OAUTH 2.0
   ========================================================================== */

const PROJECT_ROOT_DIR = path.resolve(__dirname, '..');
const FRONTEND_DIR = path.join(PROJECT_ROOT_DIR, 'frontend');
const ENV_FILE_PATH = path.join(PROJECT_ROOT_DIR, '.env');

function parseDotEnvContent(rawContent) {
  const parsed = {};
  String(rawContent || '')
    .split(/\r?\n/)
    .forEach(line => {
      const trimmed = line.trim();
      if (!trimmed || trimmed.startsWith('#')) return;
      const eqIdx = trimmed.indexOf('=');
      if (eqIdx <= 0) return;
      const key = trimmed.slice(0, eqIdx).trim();
      let val = trimmed.slice(eqIdx + 1).trim();
      if (
        (val.startsWith('"') && val.endsWith('"')) ||
        (val.startsWith("'") && val.endsWith("'"))
      ) {
        val = val.slice(1, -1);
      }
      parsed[key] = val;
    });
  return parsed;
}

function loadRuntimeEnv() {
  let fileVars = {};
  try {
    if (fs.existsSync(ENV_FILE_PATH)) {
      fileVars = parseDotEnvContent(fs.readFileSync(ENV_FILE_PATH, 'utf8'));
    }
  } catch (err) {
    console.warn('[Env] Không thể đọc file .env:', err.message);
  }
  return {
    gmailUser: String(process.env.GMAIL_USER || fileVars.GMAIL_USER || '').trim().toLowerCase(),
    gmailAppPassword: String(process.env.GMAIL_APP_PASSWORD || fileVars.GMAIL_APP_PASSWORD || '').replace(/\s+/g, ''),
    googleClientId: String(process.env.GOOGLE_CLIENT_ID || fileVars.GOOGLE_CLIENT_ID || '').trim(),
    smtpHost: String(process.env.SMTP_HOST || fileVars.SMTP_HOST || 'smtp.gmail.com').trim(),
    smtpPort: Number(process.env.SMTP_PORT || fileVars.SMTP_PORT || 465),
    smtpSecure: String(process.env.SMTP_SECURE || fileVars.SMTP_SECURE || 'true').toLowerCase() !== 'false'
  };
}

let runtimeAuthConfig = loadRuntimeEnv();

function persistDotEnvUpdates(updates) {
  let existingVars = {};
  try {
    if (fs.existsSync(ENV_FILE_PATH)) {
      existingVars = parseDotEnvContent(fs.readFileSync(ENV_FILE_PATH, 'utf8'));
    }
  } catch (e) {}

  const merged = { ...existingVars, ...updates };
  const lines = [
    '# Cấu hình Xác thực Gmail SMTP & Google OAuth 2.0 (ViecLamViet)',
    `GMAIL_USER=${merged.GMAIL_USER || ''}`,
    `GMAIL_APP_PASSWORD=${merged.GMAIL_APP_PASSWORD || ''}`,
    `GOOGLE_CLIENT_ID=${merged.GOOGLE_CLIENT_ID || ''}`
  ];
  Object.keys(merged).forEach(k => {
    if (!['GMAIL_USER', 'GMAIL_APP_PASSWORD', 'GOOGLE_CLIENT_ID'].includes(k)) {
      lines.push(`${k}=${merged[k]}`);
    }
  });
  fs.writeFileSync(ENV_FILE_PATH, lines.join('\n') + '\n', 'utf8');
}

function isSmtpConfigured() {
  return Boolean(runtimeAuthConfig.gmailUser && runtimeAuthConfig.gmailAppPassword);
}

function isGoogleOAuthConfigured() {
  return Boolean(
    runtimeAuthConfig.googleClientId &&
      runtimeAuthConfig.googleClientId.endsWith('.apps.googleusercontent.com')
  );
}

function maskEmailAddress(email) {
  const clean = String(email || '').trim();
  const atIdx = clean.indexOf('@');
  if (atIdx <= 1) return clean;
  const local = clean.slice(0, atIdx);
  const domain = clean.slice(atIdx);
  if (local.length <= 2) return `${local[0]}***${domain}`;
  return `${local.slice(0, 2)}***${local.slice(-1)}${domain}`;
}

function isLoopbackRequest(req) {
  const ip = String(req.ip || req.socket?.remoteAddress || '').trim();
  return ip === '127.0.0.1' || ip === '::1' || ip === '::ffff:127.0.0.1';
}

function createGmailTransporter(cfg = runtimeAuthConfig) {
  return nodemailer.createTransport({
    host: cfg.smtpHost || 'smtp.gmail.com',
    port: Number(cfg.smtpPort) || 465,
    secure: cfg.smtpSecure !== false,
    auth: {
      user: cfg.gmailUser,
      pass: cfg.gmailAppPassword
    },
    connectionTimeout: 10000,
    greetingTimeout: 10000,
    socketTimeout: 15000
  });
}

const PORT = process.env.PORT || 3000;
const MONGO_URI = process.env.MONGODB_URI || 'mongodb://127.0.0.1:27017/vieclamviet_db';
const DISPLAY_MONGO_URI = 'mongodb://localhost:27017/vieclamviet_db';

const app = express();
app.use(cors({ origin: '*' }));
app.use(express.json({ limit: '10mb' }));

/* ==========================================================================
   TIỆN ÍCH BẢO MẬT MẬT KHẨU, OTP GMAIL & HÀNG ĐỢI GHI TUẦN TỰ MONGODB
   ========================================================================== */

const MAX_SERVER_OTP_ATTEMPTS = 5;
const OTP_TTL_MS = 5 * 60 * 1000;
const OTP_RESEND_COOLDOWN_MS = 30 * 1000;
const emailOtpStore = new Map();

function sha256Hex(str) {
  return crypto.createHash('sha256').update(String(str || ''), 'utf8').digest('hex');
}

function hashUserPassword(userId, rawPassword) {
  return `sha256_v1$${sha256Hex(`vlv_pepper_2026|${String(userId || '')}|${String(rawPassword || '')}`)}`;
}

function validatePasswordStrictServer(password, label = 'Mật khẩu mới') {
  const val = String(password ?? '');
  if (!val) {
    return { valid: false, message: `Vui lòng nhập ${label} (không được để trống).` };
  }
  const missing = [];
  if (/\s/.test(val)) missing.push('không được chứa khoảng trắng');
  if (val.length < 6) missing.push('tối thiểu 6 ký tự');
  if (!/[A-Z]/.test(val)) missing.push('ít nhất 1 chữ cái viết HOA (A–Z)');
  if (!/[^A-Za-z0-9\s]/.test(val)) missing.push('ít nhất 1 ký tự đặc biệt (@, #, !, $...)');
  if (missing.length > 0) {
    return { valid: false, message: `${label} chưa hợp lệ: ${missing.join('; ')}.` };
  }
  return { valid: true, message: '' };
}

function validateEmailFormatServer(email) {
  const clean = String(email || '').trim().toLowerCase();
  if (!clean) {
    return { valid: false, clean: '', message: 'Vui lòng nhập địa chỉ Email (ví dụ: tenban@gmail.com).' };
  }
  if (!/^[^\s@]+@[^\s@]+\.[a-zA-Z]{2,}$/.test(clean)) {
    return { valid: false, clean, message: 'Địa chỉ Email không đúng định dạng chuẩn (ví dụ: tenban@gmail.com).' };
  }
  return { valid: true, clean, message: '' };
}

let mongoWriteQueue = Promise.resolve();
function enqueueMongoWrite(taskFn) {
  const next = mongoWriteQueue.then(taskFn, taskFn);
  mongoWriteQueue = next.catch(() => {});
  return next;
}

/* ==========================================================================
   TIỆN ÍCH CHUẨN HÓA DỮ LIỆU 13 COLLECTIONS TRONG vieclamviet_db
   ========================================================================== */

function sanitizeCollectionDoc(key, doc) {
  if (!doc) return doc;
  const obj = { ...doc };
  delete obj._id;
  delete obj.__v;
  if (key === 'users') {
    if (!obj.passwordHash && obj.password) {
      obj.passwordHash = hashUserPassword(obj.id, obj.password);
    }
    delete obj.password;
  }
  return obj;
}

function normalizeUserWritePayload(item, existingPasswordHash = null) {
  const cleanPayload = { ...item };
  if (typeof cleanPayload.password === 'string' && cleanPayload.password.length > 0) {
    cleanPayload.passwordHash = hashUserPassword(cleanPayload.id, cleanPayload.password);
  } else if (!cleanPayload.passwordHash && existingPasswordHash) {
    cleanPayload.passwordHash = existingPasswordHash;
  } else if (!cleanPayload.passwordHash) {
    cleanPayload.passwordHash = hashUserPassword(cleanPayload.id, 'ViecLam@2026');
  }
  delete cleanPayload.password;
  return cleanPayload;
}

async function cleanupLegacyZaloStringsInMongo() {
  await MODELS.interviews.updateMany(
    { mode: /zalo/i },
    { $set: { mode: 'Phỏng vấn trực tuyến (Online)' } }
  );
  const zaloReports = await MODELS.reports.find({ detail: /zalo/i }).lean();
  for (const r of zaloReports) {
    const cleanDetail = String(r.detail || '').replace(/Nhắn Zalo/gi, 'Nhắn tin qua điện thoại').replace(/qua Zalo/gi, 'qua điện thoại');
    await MODELS.reports.updateOne({ id: r.id }, { $set: { detail: cleanDetail } });
  }
  const zaloReviews = await MODELS.companyReviews.find({ comment: /zalo/i }).lean();
  for (const rv of zaloReviews) {
    const cleanComment = String(rv.comment || '').replace(/qua Zalo/gi, 'trước khi nhận việc').replace(/Zalo/gi, 'điện thoại');
    await MODELS.companyReviews.updateOne({ id: rv.id }, { $set: { comment: cleanComment } });
  }
}

async function seedDatabaseIfEmpty(forceReset = false) {
  const seed = getMasterSeedData();
  const summary = {};
  const wasRolePermEmpty = !forceReset && (await MODELS.rolePermissions.countDocuments()) === 0;

  for (const key of COLLECTION_KEYS) {
    const Model = MODELS[key];
    const rawItems = Array.isArray(seed[key]) ? seed[key] : [];
    const items = key === 'users' ? rawItems.map(u => normalizeUserWritePayload(u)) : rawItems;
    if (forceReset) {
      await Model.deleteMany({});
    }
    const existingCount = await Model.countDocuments();
    if (existingCount === 0 && items.length > 0) {
      await Model.insertMany(items, { ordered: false });
      summary[key] = items.length;
    } else {
      if (key === 'users') {
        const legacyDocs = await Model.find({ password: { $exists: true } }).lean();
        for (const doc of legacyDocs) {
          const passwordHash = doc.passwordHash || hashUserPassword(doc.id, doc.password);
          await Model.updateOne(
            { id: doc.id },
            { $set: { passwordHash }, $unset: { password: '' } }
          );
        }

        const missingRbacDocs = await Model.find({ rbacRoleId: { $exists: false } }).lean();
        for (const doc of missingRbacDocs) {
          const fallbackRbac =
            doc.role === 'admin' ? 'ROLE-SUPER-ADMIN' : doc.role === 'employer' ? 'ROLE-EMPLOYER' : 'ROLE-CANDIDATE';
          await Model.updateOne({ id: doc.id }, { $set: { rbacRoleId: fallbackRbac } });
        }

        if (wasRolePermEmpty) {
          const modSeed = items.find(u => u.id === 'USR-ADMIN-2');
          if (modSeed) {
            const modExists = await Model.exists({ id: 'USR-ADMIN-2' });
            if (!modExists) {
              await Model.create(modSeed);
            }
          }
        }
      }
      summary[key] = await Model.countDocuments();
    }
  }

  await cleanupLegacyZaloStringsInMongo();
  return summary;
}

async function getCollectionCounts() {
  const counts = {};
  await Promise.all(
    COLLECTION_KEYS.map(async key => {
      counts[key] = await MODELS[key].countDocuments();
    })
  );
  return counts;
}

async function loadAllCollectionsFromMongo() {
  const result = {};
  await Promise.all(
    COLLECTION_KEYS.map(async key => {
      const sortSpec = key === 'categories' ? { order: 1, createdAt: 1 } : { _id: 1 };
      const docs = await MODELS[key].find({}).sort(sortSpec).lean();
      result[key] = docs.map(doc => sanitizeCollectionDoc(key, doc));
    })
  );
  return result;
}

async function syncCollectionArray(key, items) {
  const Model = MODELS[key];
  if (!Model || !Array.isArray(items)) return;

  const validItems = items.filter(item => item && item.id);
  const validIds = validItems.map(item => String(item.id));

  let existingUserHashes = new Map();
  if (key === 'users' && validIds.length > 0) {
    const existingUsers = await Model.find({ id: { $in: validIds } }, { id: 1, passwordHash: 1, password: 1 }).lean();
    existingUsers.forEach(u => {
      const resolvedHash = u.passwordHash || (u.password ? hashUserPassword(u.id, u.password) : null);
      if (resolvedHash) existingUserHashes.set(String(u.id), resolvedHash);
    });
  }

  await Model.deleteMany({ id: { $nin: validIds } });

  if (validItems.length > 0) {
    const ops = validItems.map(item => {
      let cleanPayload = { ...item };
      delete cleanPayload._id;
      delete cleanPayload.__v;
      delete cleanPayload.createdAt;
      delete cleanPayload.updatedAt;
      if (item.createdAt && typeof item.createdAt === 'string') {
        cleanPayload.createdAt = item.createdAt;
      }

      if (key === 'users') {
        cleanPayload = normalizeUserWritePayload(cleanPayload, existingUserHashes.get(String(item.id)));
        return {
          updateOne: {
            filter: { id: String(item.id) },
            update: { $set: cleanPayload, $unset: { password: '' } },
            upsert: true
          }
        };
      }

      return {
        updateOne: {
          filter: { id: String(item.id) },
          update: { $set: cleanPayload },
          upsert: true
        }
      };
    });
    await Model.bulkWrite(ops, { ordered: false });
  }
}

/* ==========================================================================
   API XÁC THỰC GMAIL OTP THẬT (SMTP) & GOOGLE OAUTH 2.0 THẬT
   ========================================================================== */

app.get('/api/auth/config', (req, res) => {
  runtimeAuthConfig = loadRuntimeEnv();
  res.set('Cache-Control', 'no-store, no-cache, must-revalidate');
  res.json({
    ok: true,
    smtpConfigured: isSmtpConfigured(),
    googleOAuthConfigured: isGoogleOAuthConfigured(),
    googleClientId: runtimeAuthConfig.googleClientId || ''
  });
});

app.post('/api/auth/send-gmail-otp', async (req, res) => {
  try {
    const purpose = req.body?.purpose === 'forgot' ? 'forgot' : 'login';
    const emailCheck = validateEmailFormatServer(req.body?.email);
    if (!emailCheck.valid) {
      return res.status(400).json({ ok: false, error: emailCheck.message });
    }

    const cleanEmail = emailCheck.clean;
    const allUsers = await MODELS.users.find({}).lean();
    const found = allUsers.find(u => String(u.email || '').trim().toLowerCase() === cleanEmail);

    if (!found) {
      return res.status(404).json({
        ok: false,
        error: `Địa chỉ Email "${cleanEmail}" chưa được đăng ký tài khoản trên ViecLamViet. Vui lòng kiểm tra lại hoặc đăng ký mới.`
      });
    }

    if (found.status === 'LOCKED') {
      return res.status(403).json({
        ok: false,
        error: 'Tài khoản này đã bị Quản trị viên khóa do vi phạm quy chuẩn 3 KHÔNG. Không thể nhận mã OTP.'
      });
    }

    if (purpose === 'login' && found.role === 'admin') {
      return res.status(403).json({
        ok: false,
        error:
          'Vì lý do bảo mật hệ thống, tài khoản Quản trị viên bắt buộc đăng nhập bằng Mật khẩu chuẩn (không dùng OTP không mật khẩu).'
      });
    }

    if (!isSmtpConfigured()) {
      return res.status(503).json({
        ok: false,
        code: 'SMTP_NOT_CONFIGURED',
        error: 'Dịch vụ gửi mã OTP qua Email hiện chưa được cấu hình trên máy chủ (.env).'
      });
    }

    const storeKey = `${purpose}:${cleanEmail}`;
    const existingOtp = emailOtpStore.get(storeKey);
    if (existingOtp && existingOtp.resendUntil > Date.now()) {
      const waitSec = Math.max(1, Math.ceil((existingOtp.resendUntil - Date.now()) / 1000));
      return res.status(429).json({
        ok: false,
        error: `Vui lòng đợi ${waitSec} giây trước khi yêu cầu gửi lại mã OTP mới.`
      });
    }

    const otpCode = String(crypto.randomInt(100000, 1000000));
    const actionLabel =
      purpose === 'forgot' ? 'Đặt lại mật khẩu tài khoản' : 'Đăng nhập nhanh bằng mã OTP Gmail';

    const transporter = createGmailTransporter();
    try {
      await transporter.sendMail({
        from: `"ViecLamViet Bảo Mật" <${runtimeAuthConfig.gmailUser}>`,
        to: found.email,
        subject: `[ViecLamViet] Mã xác thực OTP: ${otpCode} (${actionLabel})`,
        html: `
          <div style="font-family: Arial, sans-serif; max-width: 520px; margin: 0 auto; border: 1px solid #bae6fd; border-radius: 14px; overflow: hidden; background: #ffffff;">
            <div style="background: linear-gradient(135deg, #0284c7, #0ea5e9); padding: 18px 22px; color: #ffffff;">
              <div style="font-size: 18px; font-weight: 800; letter-spacing: -0.01em;">ViecLamViet — Việc Thật • Lương Thật</div>
              <div style="font-size: 12px; opacity: 0.92; margin-top: 2px;">Hệ thống Xác thực Bảo mật qua Gmail</div>
            </div>
            <div style="padding: 22px; color: #0f172a; line-height: 1.55; font-size: 14px;">
              <p style="margin: 0 0 10px;">Xin chào <strong>${found.name}</strong>,</p>
              <p style="margin: 0 0 16px;">Bạn vừa yêu cầu mã xác thực cho thao tác <strong>${actionLabel}</strong> trên cổng ViecLamViet. Mã OTP 6 chữ số của bạn là:</p>
              <div style="text-align: center; margin: 18px 0; padding: 14px; background: #f0f9ff; border: 1.5px dashed #0284c7; border-radius: 10px;">
                <span style="font-size: 28px; font-weight: 800; letter-spacing: 0.24em; color: #0369a1;">${otpCode}</span>
              </div>
              <p style="margin: 0 0 8px; font-size: 12.5px; color: #475569;">• Mã có hiệu lực trong vòng <strong>05 phút</strong> và tự động hủy nếu nhập sai quá 5 lần.</p>
              <p style="margin: 0; font-size: 12.5px; color: #dc2626; font-weight: 600;">• Tuyệt đối không chia sẻ mã này cho bất kỳ ai để bảo vệ tài khoản của bạn.</p>
            </div>
          </div>
        `
      });
    } catch (mailErr) {
      return res.status(502).json({
        ok: false,
        error: `Gửi thư qua SMTP Gmail không thành công: ${mailErr.message}. Vui lòng kiểm tra kết nối mạng hoặc Mật khẩu ứng dụng Gmail.`
      });
    }

    emailOtpStore.set(storeKey, {
      userId: found.id,
      email: cleanEmail,
      purpose,
      otpHash: sha256Hex(otpCode),
      expiresAt: Date.now() + OTP_TTL_MS,
      resendUntil: Date.now() + OTP_RESEND_COOLDOWN_MS,
      wrongAttempts: 0
    });

    return res.json({
      ok: true,
      maskedEmail: maskEmailAddress(found.email),
      expiresInSeconds: 300,
      resendCooldownSeconds: 30
    });
  } catch (err) {
    return res.status(500).json({ ok: false, error: err.message });
  }
});

app.post('/api/auth/verify-gmail-otp-login', async (req, res) => {
  try {
    const emailCheck = validateEmailFormatServer(req.body?.email);
    if (!emailCheck.valid) {
      return res.status(400).json({ ok: false, field: 'email', error: emailCheck.message });
    }
    const cleanEmail = emailCheck.clean;
    const enteredCode = String(req.body?.otpCode ?? '').trim();
    const storeKey = `login:${cleanEmail}`;
    const record = emailOtpStore.get(storeKey);

    if (!record) {
      return res.status(400).json({
        ok: false,
        code: 'OTP_MISSING_OR_EMAIL_SWAPPED',
        field: 'email',
        error:
          'Chưa có mã OTP hợp lệ cho địa chỉ Email này (hoặc Email đã thay đổi so với lúc gửi mã). Vui lòng bấm "Nhận mã OTP" lại.'
      });
    }

    if (Date.now() > record.expiresAt) {
      emailOtpStore.delete(storeKey);
      return res.status(400).json({
        ok: false,
        field: 'otpCode',
        error: 'Mã OTP đã hết hạn (quá 5 phút). Vui lòng bấm gửi lại mã mới qua Gmail.'
      });
    }

    if (!enteredCode) {
      return res.status(400).json({
        ok: false,
        field: 'otpCode',
        error: 'Vui lòng nhập mã xác thực OTP gồm 6 chữ số đã gửi về hộp thư Gmail.'
      });
    }

    if (!/^\d{6}$/.test(enteredCode) || sha256Hex(enteredCode) !== record.otpHash) {
      record.wrongAttempts = (record.wrongAttempts || 0) + 1;
      if (record.wrongAttempts >= MAX_SERVER_OTP_ATTEMPTS) {
        emailOtpStore.delete(storeKey);
        return res.status(429).json({
          ok: false,
          code: 'OTP_CANCELLED',
          field: 'otpCode',
          error: `Bạn đã nhập sai OTP quá ${MAX_SERVER_OTP_ATTEMPTS} lần. Mã OTP đã bị hủy để bảo mật — vui lòng nhận mã mới.`
        });
      }
      const remain = MAX_SERVER_OTP_ATTEMPTS - record.wrongAttempts;
      return res.status(401).json({
        ok: false,
        field: 'otpCode',
        error: `Mã xác thực OTP không chính xác (còn ${remain} lần thử).`
      });
    }

    const found = await MODELS.users.findOne({ id: record.userId }).lean();
    emailOtpStore.delete(storeKey);

    if (!found) {
      return res.status(404).json({ ok: false, error: 'Tài khoản không còn tồn tại trên hệ thống.' });
    }
    if (found.status === 'LOCKED') {
      return res.status(403).json({
        ok: false,
        error: 'Tài khoản này đã bị Quản trị viên khóa do vi phạm quy chuẩn 3 KHÔNG.'
      });
    }
    if (found.role === 'admin') {
      return res.status(403).json({
        ok: false,
        error: 'Tài khoản Quản trị viên bắt buộc đăng nhập bằng mật khẩu chuẩn.'
      });
    }

    return res.json({ ok: true, user: sanitizeCollectionDoc('users', found) });
  } catch (err) {
    return res.status(500).json({ ok: false, error: err.message });
  }
});

app.post('/api/auth/reset-password-gmail-otp', async (req, res) => {
  try {
    const emailCheck = validateEmailFormatServer(req.body?.email);
    if (!emailCheck.valid) {
      return res.status(400).json({ ok: false, field: 'email', error: emailCheck.message });
    }
    const cleanEmail = emailCheck.clean;
    const enteredCode = String(req.body?.otpCode ?? '').trim();
    const newPassword = String(req.body?.newPassword ?? '');
    const confirmPassword = String(req.body?.confirmPassword ?? '');

    const storeKey = `forgot:${cleanEmail}`;
    const record = emailOtpStore.get(storeKey);
    if (!record) {
      return res.status(400).json({
        ok: false,
        code: 'OTP_MISSING_OR_EMAIL_SWAPPED',
        field: 'email',
        error:
          'Chưa có mã OTP khôi phục cho địa chỉ Email này (hoặc Email đã thay đổi so với lúc gửi mã). Vui lòng bấm "Gửi mã OTP" lại.'
      });
    }

    if (Date.now() > record.expiresAt) {
      emailOtpStore.delete(storeKey);
      return res.status(400).json({
        ok: false,
        field: 'otpCode',
        error: 'Mã OTP đã hết hạn (quá 5 phút). Vui lòng bấm gửi lại mã mới.'
      });
    }

    if (!enteredCode) {
      return res.status(400).json({
        ok: false,
        field: 'otpCode',
        error: 'Vui lòng nhập mã OTP 6 chữ số đã gửi về Gmail.'
      });
    }

    if (!/^\d{6}$/.test(enteredCode) || sha256Hex(enteredCode) !== record.otpHash) {
      record.wrongAttempts = (record.wrongAttempts || 0) + 1;
      if (record.wrongAttempts >= MAX_SERVER_OTP_ATTEMPTS) {
        emailOtpStore.delete(storeKey);
        return res.status(429).json({
          ok: false,
          code: 'OTP_CANCELLED',
          field: 'email',
          error: `Bạn đã nhập sai OTP quá ${MAX_SERVER_OTP_ATTEMPTS} lần. Mã khôi phục đã bị hủy — vui lòng bấm Gửi mã OTP mới.`
        });
      }
      const remain = MAX_SERVER_OTP_ATTEMPTS - record.wrongAttempts;
      return res.status(401).json({
        ok: false,
        field: 'otpCode',
        error: `Mã OTP 6 chữ số không chính xác (còn ${remain} lần thử).`
      });
    }

    const pwCheck = validatePasswordStrictServer(newPassword, 'Mật khẩu mới');
    if (!pwCheck.valid) {
      return res.status(400).json({ ok: false, field: 'newPassword', error: pwCheck.message });
    }

    if (newPassword !== confirmPassword) {
      return res.status(400).json({
        ok: false,
        field: 'confirmPassword',
        error: 'Mật khẩu xác nhận nhập lại không khớp với mật khẩu mới.'
      });
    }

    const found = await MODELS.users.findOne({ id: record.userId }).lean();
    if (!found) {
      emailOtpStore.delete(storeKey);
      return res.status(404).json({ ok: false, error: 'Không tìm thấy tài khoản cần đặt lại mật khẩu.' });
    }
    if (found.status === 'LOCKED') {
      emailOtpStore.delete(storeKey);
      return res.status(403).json({ ok: false, error: 'Tài khoản đang bị khóa, không thể đặt lại mật khẩu.' });
    }

    const nextHash = hashUserPassword(found.id, newPassword);
    const currentHash = found.passwordHash || (found.password ? hashUserPassword(found.id, found.password) : '');
    if (nextHash === currentHash) {
      return res.status(400).json({
        ok: false,
        field: 'newPassword',
        error: 'Mật khẩu mới không được trùng với mật khẩu hiện tại của bạn.'
      });
    }

    const updatedDoc = await enqueueMongoWrite(async () => {
      return MODELS.users
        .findOneAndUpdate(
          { id: found.id },
          { $set: { passwordHash: nextHash }, $unset: { password: '' } },
          { returnDocument: 'after' }
        )
        .lean();
    });

    emailOtpStore.delete(storeKey);
    return res.json({ ok: true, user: sanitizeCollectionDoc('users', updatedDoc) });
  } catch (err) {
    return res.status(500).json({ ok: false, error: err.message });
  }
});

app.post('/api/auth/google-oauth', async (req, res) => {
  try {
    if (!isGoogleOAuthConfigured()) {
      return res.status(503).json({
        ok: false,
        code: 'GOOGLE_OAUTH_NOT_CONFIGURED',
        error: 'Chức năng đăng nhập Google OAuth hiện chưa được cấu hình trên máy chủ (.env).'
      });
    }

    const expectedClientId = runtimeAuthConfig.googleClientId;
    const accessToken = String(req.body?.accessToken ?? '').trim();
    const idToken = String(req.body?.idToken ?? req.body?.credential ?? '').trim();

    if (!accessToken && !idToken) {
      return res.status(400).json({ ok: false, error: 'Thiếu mã xác thực phiên đăng nhập từ Google.' });
    }

    const oauthVerifyBase = process.env.GOOGLE_OAUTH_VERIFY_BASE_URL || 'https://oauth2.googleapis.com';
    const googleApiBase = process.env.GOOGLE_API_BASE_URL || 'https://www.googleapis.com';

    let verifiedEmail = '';
    let verifiedName = '';
    let googleSub = '';

    if (accessToken) {
      const tokenInfoRes = await fetch(
        `${oauthVerifyBase}/tokeninfo?access_token=${encodeURIComponent(accessToken)}`
      );
      if (!tokenInfoRes.ok) {
        return res.status(401).json({ ok: false, error: 'Token truy cập Google không hợp lệ hoặc đã hết hạn.' });
      }
      const tokenInfo = await tokenInfoRes.json();
      if (tokenInfo.aud !== expectedClientId && tokenInfo.azp !== expectedClientId) {
        return res.status(401).json({ ok: false, error: 'Token Google không thuộc ứng dụng ViecLamViet (sai Client ID).' });
      }
      if (tokenInfo.email_verified !== 'true' && tokenInfo.email_verified !== true) {
        return res.status(401).json({ ok: false, error: 'Tài khoản Google này chưa được xác minh địa chỉ Email.' });
      }

      const profileRes = await fetch(`${googleApiBase}/oauth2/v3/userinfo`, {
        headers: { Authorization: `Bearer ${accessToken}` }
      });
      if (!profileRes.ok) {
        return res.status(401).json({ ok: false, error: 'Không thể lấy thông tin hồ sơ từ máy chủ Google.' });
      }
      const profile = await profileRes.json();
      verifiedEmail = String(profile.email || tokenInfo.email || '').trim().toLowerCase();
      verifiedName = String(profile.name || verifiedEmail.split('@')[0] || 'Người lao động').trim();
      googleSub = String(profile.sub || tokenInfo.sub || '').trim();
    } else {
      const idInfoRes = await fetch(
        `${oauthVerifyBase}/tokeninfo?id_token=${encodeURIComponent(idToken)}`
      );
      if (!idInfoRes.ok) {
        return res.status(401).json({ ok: false, error: 'Chữ ký ID Token của Google không hợp lệ hoặc đã hết hạn.' });
      }
      const idInfo = await idInfoRes.json();
      if (idInfo.aud !== expectedClientId) {
        return res.status(401).json({ ok: false, error: 'ID Token Google không khớp với Google Client ID của hệ thống.' });
      }
      if (idInfo.email_verified !== 'true' && idInfo.email_verified !== true) {
        return res.status(401).json({ ok: false, error: 'Địa chỉ Gmail trên tài khoản Google chưa được xác minh.' });
      }
      verifiedEmail = String(idInfo.email || '').trim().toLowerCase();
      verifiedName = String(idInfo.name || verifiedEmail.split('@')[0] || 'Người lao động').trim();
      googleSub = String(idInfo.sub || '').trim();
    }

    if (!verifiedEmail) {
      return res.status(400).json({ ok: false, error: 'Google không trả về địa chỉ Email hợp lệ.' });
    }

    const allUsers = await MODELS.users.find({}).lean();
    const existing = allUsers.find(u => String(u.email || '').trim().toLowerCase() === verifiedEmail);

    if (existing) {
      if (existing.status === 'LOCKED') {
        return res.status(403).json({
          ok: false,
          error: 'Tài khoản này đã bị Quản trị viên khóa do vi phạm quy chuẩn 3 KHÔNG.'
        });
      }
      if (existing.role === 'admin') {
        return res.status(403).json({
          ok: false,
          error:
            'Vì lý do bảo mật hệ thống, tài khoản Quản trị viên bắt buộc đăng nhập bằng Mật khẩu chuẩn (không đăng nhập qua Google OAuth).'
        });
      }

      const updatedExisting = await enqueueMongoWrite(async () => {
        return MODELS.users
          .findOneAndUpdate(
            { id: existing.id },
            { $set: { googleSub: googleSub || existing.googleSub || '' } },
            { returnDocument: 'after' }
          )
          .lean();
      });

      return res.json({
        ok: true,
        isNewUser: false,
        user: sanitizeCollectionDoc('users', updatedExisting || existing)
      });
    }

    // Tự động khởi tạo tài khoản Ứng viên (candidate) cho địa chỉ Gmail thật lần đầu đăng nhập
    const newCandId = 'USR-CAND-' + crypto.randomInt(1000, 9999);
    const randomInitialPw = `Google@${crypto.randomBytes(6).toString('hex')}A1!`;
    const todayStr = new Date().toISOString().split('T')[0];
    const cleanDisplayName =
      verifiedName.replace(/[0-9@#$%^&*+=<>{}[\]\\|~`]/g, '').trim() || 'Người tìm việc';

    const newCandDoc = {
      id: newCandId,
      role: 'candidate',
      rbacRoleId: 'ROLE-CANDIDATE',
      name: cleanDisplayName,
      email: verifiedEmail,
      phone: '',
      googleSub,
      authProvider: 'google',
      passwordHash: hashUserPassword(newCandId, randomInitialPw),
      status: 'ACTIVE',
      createdAt: todayStr,
      location: 'Hà Nội / KCN Bắc Thăng Long',
      savedJobIds: [],
      cvProfile: {
        name: cleanDisplayName,
        phone: '',
        title: 'Nhân viên Kỹ thuật / Sản xuất',
        location: 'Hà Nội / KCN Bắc Thăng Long',
        exp: '- Sẵn sàng học hỏi công việc mới, tuân thủ nội quy an toàn lao động.',
        skills: 'Chăm chỉ đúng giờ, Sức khỏe tốt, Làm việc nhóm',
        edu: 'Tốt nghiệp THPT / Trung cấp Nghề'
      }
    };

    const createdUser = await enqueueMongoWrite(async () => {
      await MODELS.users.create(newCandDoc);
      await MODELS.notifications.create({
        id: 'NOTIF-' + crypto.randomInt(10000, 99999),
        targetRole: 'candidate',
        targetUserId: newCandId,
        actionType: 'system',
        title: `Chào mừng ${cleanDisplayName} đăng nhập qua Google!`,
        desc: 'Tài khoản Gmail của bạn đã được xác thực. Bạn có thể bổ sung Số điện thoại trong Hồ sơ CV 1-Chạm để đặt lịch phỏng vấn.',
        time: 'Vừa xong',
        unread: true
      });
      const saved = await MODELS.users.findOne({ id: newCandId }).lean();
      return sanitizeCollectionDoc('users', saved);
    });

    return res.json({
      ok: true,
      isNewUser: true,
      user: createdUser
    });
  } catch (err) {
    return res.status(500).json({ ok: false, error: err.message });
  }
});

/* ==========================================================================
   API ROUTES CHO HỆ THỐNG ĐỒNG BỘ MONGODB 2 CHIỀU & XÁC THỰC MẬT KHẨU
   ========================================================================== */

app.get('/api/health', async (req, res) => {
  try {
    const isConnected = mongoose.connection.readyState === 1;
    const counts = isConnected ? await getCollectionCounts() : {};
    res.json({
      ok: true,
      connected: isConnected,
      dbName: 'vieclamviet_db',
      mongoUri: DISPLAY_MONGO_URI,
      collectionCount: COLLECTION_KEYS.length,
      counts
    });
  } catch (err) {
    res.status(500).json({ ok: false, connected: false, error: err.message });
  }
});

app.post('/api/auth/login', async (req, res) => {
  try {
    const { identifier, password } = req.body || {};
    if (!identifier || !password) {
      return res.status(400).json({ ok: false, error: 'Vui lòng nhập đầy đủ định danh và mật khẩu.' });
    }
    const cleanId = String(identifier).trim().toLowerCase();
    const cleanPhone = String(identifier).replace(/[\s.-]+/g, '');

    const users = await MODELS.users.find({}).lean();
    const found = users.find(
      u =>
        String(u.email || '').toLowerCase() === cleanId ||
        (cleanPhone.length >= 9 && String(u.phone || '').replace(/[\s.-]+/g, '') === cleanPhone)
    );
    if (!found) {
      return res.status(401).json({ ok: false, error: 'Tài khoản hoặc mật khẩu không chính xác.' });
    }
    const expectedHash = found.passwordHash || (found.password ? hashUserPassword(found.id, found.password) : '');
    if (hashUserPassword(found.id, password) !== expectedHash) {
      return res.status(401).json({ ok: false, error: 'Tài khoản hoặc mật khẩu không chính xác.' });
    }
    if (found.status === 'LOCKED') {
      return res.status(403).json({
        ok: false,
        error: 'Tài khoản này đã bị Quản trị viên khóa do vi phạm quy chuẩn 3 KHÔNG.'
      });
    }
    return res.json({ ok: true, user: sanitizeCollectionDoc('users', found) });
  } catch (err) {
    return res.status(500).json({ ok: false, error: err.message });
  }
});

app.get('/api/bootstrap', async (req, res) => {
  try {
    const data = await loadAllCollectionsFromMongo();
    const counts = {};
    for (const k of COLLECTION_KEYS) {
      counts[k] = Array.isArray(data[k]) ? data[k].length : 0;
    }
    res.json({
      ok: true,
      connected: true,
      dbName: 'vieclamviet_db',
      mongoUri: DISPLAY_MONGO_URI,
      collectionCount: COLLECTION_KEYS.length,
      counts,
      data
    });
  } catch (err) {
    console.error('Lỗi GET /api/bootstrap:', err);
    res.status(500).json({ ok: false, error: err.message });
  }
});

app.post('/api/sync', async (req, res) => {
  try {
    const incoming = req.body && req.body.data ? req.body.data : req.body;
    if (!incoming || typeof incoming !== 'object') {
      return res.status(400).json({ ok: false, error: 'Dữ liệu đồng bộ không hợp lệ.' });
    }

    const counts = await enqueueMongoWrite(async () => {
      await Promise.all(
        COLLECTION_KEYS.map(async key => {
          if (Array.isArray(incoming[key])) {
            await syncCollectionArray(key, incoming[key]);
          }
        })
      );
      return getCollectionCounts();
    });

    res.json({
      ok: true,
      connected: true,
      dbName: 'vieclamviet_db',
      mongoUri: DISPLAY_MONGO_URI,
      counts
    });
  } catch (err) {
    console.error('Lỗi POST /api/sync:', err);
    res.status(500).json({ ok: false, error: err.message });
  }
});

async function hasBackendAdminPermission(actor, permKey) {
  if (!actor || actor.role !== 'admin' || actor.status === 'LOCKED') return false;
  if (actor.id === 'USR-ADMIN-1' || actor.rbacRoleId === 'ROLE-SUPER-ADMIN') return true;
  if (Array.isArray(actor.customPermissions)) {
    return actor.customPermissions.includes(permKey);
  }
  const roleId = actor.rbacRoleId || 'ROLE-SUPER-ADMIN';
  const roleDoc = await MODELS.rolePermissions.findOne({ id: roleId }).lean();
  return Boolean(roleDoc && Array.isArray(roleDoc.permissions) && roleDoc.permissions.includes(permKey));
}

app.post('/api/reset-seed', async (req, res) => {
  try {
    const actorUserId = String(req.body?.actorUserId || '').trim();
    const existingAdminCount = await MODELS.users.countDocuments({ role: 'admin' });
    if (existingAdminCount > 0) {
      if (!actorUserId) {
        return res.status(403).json({
          ok: false,
          error: 'Chỉ Quản trị viên có quyền Quản trị Database mới được phép khôi phục dữ liệu gốc.'
        });
      }
      const actor = await MODELS.users.findOne({ id: actorUserId }).lean();
      const allowed = await hasBackendAdminPermission(actor, 'perm_database');
      if (!allowed) {
        return res.status(403).json({
          ok: false,
          error: 'Tài khoản không đủ thẩm quyền Quản trị Database (perm_database) để khôi phục dữ liệu gốc trên MongoDB.'
        });
      }
    }

    const { counts, data } = await enqueueMongoWrite(async () => {
      const c = await seedDatabaseIfEmpty(true);
      const d = await loadAllCollectionsFromMongo();
      return { counts: c, data: d };
    });
    res.json({
      ok: true,
      connected: true,
      dbName: 'vieclamviet_db',
      mongoUri: DISPLAY_MONGO_URI,
      counts,
      data
    });
  } catch (err) {
    console.error('Lỗi POST /api/reset-seed:', err);
    res.status(500).json({ ok: false, error: err.message });
  }
});

// REST CRUD trực tiếp cho từng Collection
app.get('/api/collections/:key', async (req, res) => {
  const key = req.params.key;
  const Model = MODELS[key];
  if (!Model) return res.status(404).json({ ok: false, error: 'Collection không tồn tại.' });
  const docs = await Model.find({}).lean();
  res.json({ ok: true, items: docs.map(doc => sanitizeCollectionDoc(key, doc)) });
});

app.post('/api/collections/:key', async (req, res) => {
  try {
    const key = req.params.key;
    const Model = MODELS[key];
    if (!Model) return res.status(404).json({ ok: false, error: 'Collection không tồn tại.' });
    const rawItem = req.body;
    if (!rawItem || !rawItem.id) {
      return res.status(400).json({ ok: false, error: 'Thiếu mã định danh id cho bản ghi.' });
    }
    const saved = await enqueueMongoWrite(async () => {
      let payload = { ...rawItem };
      if (key === 'users') {
        const existing = await Model.findOne({ id: String(rawItem.id) }).lean();
        const prevHash = existing
          ? existing.passwordHash || (existing.password ? hashUserPassword(existing.id, existing.password) : null)
          : null;
        payload = normalizeUserWritePayload(payload, prevHash);
        const doc = await Model.findOneAndUpdate(
          { id: String(rawItem.id) },
          { $set: payload, $unset: { password: '' } },
          { upsert: true, returnDocument: 'after' }
        ).lean();
        return sanitizeCollectionDoc(key, doc);
      }
      const doc = await Model.findOneAndUpdate(
        { id: String(rawItem.id) },
        { $set: payload },
        { upsert: true, returnDocument: 'after' }
      ).lean();
      return sanitizeCollectionDoc(key, doc);
    });
    res.json({ ok: true, item: saved });
  } catch (err) {
    res.status(500).json({ ok: false, error: err.message });
  }
});

app.delete('/api/collections/:key/:id', async (req, res) => {
  try {
    const Model = MODELS[req.params.key];
    if (!Model) return res.status(404).json({ ok: false, error: 'Collection không tồn tại.' });
    await enqueueMongoWrite(async () => {
      await Model.deleteOne({ id: String(req.params.id) });
    });
    res.json({ ok: true });
  } catch (err) {
    res.status(500).json({ ok: false, error: err.message });
  }
});

// Phục vụ toàn bộ tầng giao diện tĩnh từ thư mục frontend/
app.use(express.static(FRONTEND_DIR));

/* ==========================================================================
   KHỞI ĐỘNG KẾT NỐI MONGODB & SERVER
   ========================================================================== */

async function bootstrapServer() {
  try {
    await mongoose.connect(MONGO_URI);
    console.log(`[MongoDB] Đã kết nối thành công tới: ${MONGO_URI}`);

    const forceReseed = process.argv.includes('--reseed');
    const summary = await seedDatabaseIfEmpty(forceReseed);
    console.log('[MongoDB] Trạng thái 13 Collections trong vieclamviet_db:', summary);

    if (forceReseed) {
      console.log('[MongoDB] Đã hoàn tất khởi tạo lại dữ liệu mẫu (--reseed).');
      process.exit(0);
    }

    app.listen(PORT, async () => {
      console.log(`[Server] ViecLamViet đang chạy tại http://localhost:${PORT}`);
      console.log(
        `[Auth]   Google OAuth : ${isGoogleOAuthConfigured() ? 'ĐÃ KẾT NỐI' : 'CHƯA CẤU HÌNH (.env)'}`
      );
      if (isSmtpConfigured()) {
        try {
          await createGmailTransporter().verify();
          console.log(`[Auth]   Gmail SMTP   : ĐÃ KẾT NỐI (${runtimeAuthConfig.gmailUser})`);
        } catch (smtpErr) {
          console.warn(`[Auth]   Gmail SMTP   : LỖI XÁC THỰC (${smtpErr.message})`);
        }
      } else {
        console.log('[Auth]   Gmail SMTP   : CHƯA CẤU HÌNH (.env)');
      }
    });
  } catch (err) {
    console.error('[MongoDB] Không thể kết nối MongoDB:', err.message);
    process.exit(1);
  }
}

bootstrapServer();
