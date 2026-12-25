import { admin } from './supabase.js';

// ---------- أخطاء واضحة ----------
export function httpError(status, message) {
  const e = new Error(message);
  e.status = status;
  e.expose = true;
  return e;
}

export const h = (fn) => async (req, res, next) => {
  try {
    await fn(req, res, next);
  } catch (e) {
    if (!e.expose) console.error('[server error]', e);
    if (res.headersSent) return;
    res.status(e.status || 500).json({ error: e.expose ? e.message : 'حدث خطأ غير متوقع في الخادم' });
  }
};

// ---------- التحقق من المدخلات ----------
export function requireFields(body, fields, labels = {}) {
  for (const f of fields) {
    if (body[f] === undefined || body[f] === null || String(body[f]).trim() === '') {
      throw httpError(400, `الحقل "${labels[f] || f}" مطلوب`);
    }
  }
}

export const clean = (v, max = 300) => (v === undefined || v === null ? null : String(v).trim().slice(0, max) || null);

export function validateLoginCode(code) {
  const c = String(code || '').trim();
  if (!/^[A-Za-z0-9._-]{3,30}$/.test(c)) {
    throw httpError(400, 'الرقم/اسم المستخدم يجب أن يتكون من 3 إلى 30 حرفاً إنجليزياً أو رقماً بدون مسافات');
  }
  return c;
}

export function validatePassword(pw) {
  const p = String(pw || '');
  if (p.length < 6) throw httpError(400, 'كلمة المرور يجب ألا تقل عن 6 أحرف');
  if (p.length > 100) throw httpError(400, 'كلمة المرور طويلة جداً');
  return p;
}

export function validateGrade(g) {
  const n = Number(g);
  if (!Number.isInteger(n) || n < 1 || n > 9) throw httpError(400, 'الصف الدراسي غير صحيح');
  return n;
}

export function validateDate(d, field = 'التاريخ') {
  const s = String(d || '').trim();
  if (!/^\d{4}-\d{2}-\d{2}$/.test(s)) throw httpError(400, `${field} غير صحيح (الصيغة YYYY-MM-DD)`);
  return s;
}

export const GRADES = [1, 2, 3, 4, 5, 6, 7, 8, 9];
export const ATT_STATUSES = ['present', 'absent', 'late', 'excused'];
export const EXAM_TYPES = ['exam', 'quiz', 'homework', 'project', 'participation'];
export const STUDENT_STATUSES = ['active', 'transferred', 'graduated', 'suspended'];

// ---------- سجل التعديلات ----------
export async function logActivity(actor, action, entity_type, entity_id, description, details = null) {
  try {
    await admin.from('activity_log').insert({
      actor_id: actor?.id || null,
      actor_name: actor?.full_name || 'النظام',
      actor_role: actor?.role || 'system',
      action,
      entity_type,
      entity_id: entity_id || null,
      description,
      details: details || null,
    });
  } catch (e) {
    console.error('[activity_log]', e);
  }
}

// ---------- البث الفوري (SSE) ----------
const sseClients = new Set();

export function registerSse(req, res, user) {
  res.set({
    'Content-Type': 'text/event-stream; charset=utf-8',
    'Cache-Control': 'no-cache, no-transform',
    Connection: 'keep-alive',
    'X-Accel-Buffering': 'no',
  });
  res.flushHeaders?.();
  res.write(`data: ${JSON.stringify({ entity: 'hello', at: Date.now() })}\n\n`);
  const client = { res, user };
  sseClients.add(client);
  req.on('close', () => sseClients.delete(client));
}

export function broadcast(entity, extra = {}) {
  const payload = `data: ${JSON.stringify({ entity, ...extra, at: Date.now() })}\n\n`;
  for (const c of sseClients) {
    try {
      c.res.write(payload);
    } catch {
      sseClients.delete(c);
    }
  }
}

const heartbeat = setInterval(() => {
  for (const c of sseClients) {
    try {
      c.res.write(`: ping\n\n`);
    } catch {
      sseClients.delete(c);
    }
  }
}, 20000);
heartbeat.unref?.();
