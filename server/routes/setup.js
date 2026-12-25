import { Router } from 'express';
import { admin, isConfigured, loginEmail } from '../supabase.js';
import { h, httpError, requireFields, validateLoginCode, validatePassword, logActivity } from '../util.js';

export const setupRouter = Router();

function isMissingTable(error) {
  const code = error?.code || '';
  const msg = error?.message || '';
  return code === '42P01' || code === 'PGRST205' || /does not exist|schema cache|relation .* does not exist/i.test(msg);
}

setupRouter.get(
  '/status',
  h(async (req, res) => {
    if (!isConfigured) {
      return res.json({ configured: false, schema_ready: false, initialized: false });
    }
    const { error } = await admin.from('profiles').select('id', { head: true, count: 'exact' }).limit(1);
    if (error) {
      return res.json({
        configured: true,
        schema_ready: false,
        initialized: false,
        detail: isMissingTable(error) ? 'schema_missing' : 'db_error',
      });
    }
    const { count, error: ce } = await admin
      .from('profiles')
      .select('id', { head: true, count: 'exact' })
      .eq('role', 'admin');
    if (ce) return res.json({ configured: true, schema_ready: false, initialized: false, detail: 'db_error' });
    res.json({ configured: true, schema_ready: true, initialized: (count || 0) > 0 });
  })
);

// التهيئة الأولى: مسموحة فقط عند عدم وجود أي حساب مدير
setupRouter.post(
  '/init',
  h(async (req, res) => {
    if (!isConfigured) throw httpError(503, 'لم يتم ربط قاعدة البيانات بعد');
    const { data: admins, error: ae } = await admin.from('profiles').select('id').eq('role', 'admin').limit(1);
    if (ae) {
      if (isMissingTable(ae)) throw httpError(503, 'قاعدة البيانات غير مهيأة: نفّذ ملف supabase/schema.sql أولاً');
      throw httpError(500, 'تعذر التحقق من حالة النظام');
    }
    if (admins && admins.length > 0) throw httpError(403, 'تمت تهيئة النظام مسبقاً، يمكنك تسجيل الدخول بحساب المدير');

    const b = req.body || {};
    requireFields(b, ['full_name', 'login_code', 'password'], {
      full_name: 'اسم المدير',
      login_code: 'اسم المستخدم',
      password: 'كلمة المرور',
    });
    const code = validateLoginCode(b.login_code);
    const password = validatePassword(b.password);
    const fullName = String(b.full_name).trim().slice(0, 120);

    const { data: exists } = await admin.from('profiles').select('id').eq('login_code', code).maybeSingle();
    if (exists) throw httpError(409, 'اسم المستخدم محجوز، اختر اسماً آخر');

    const email = loginEmail(code);
    const { data: created, error } = await admin.auth.admin.createUser({
      email,
      password,
      email_confirm: true,
      user_metadata: { full_name: fullName, role: 'admin' },
    });
    if (error || !created?.user) throw httpError(400, 'تعذر إنشاء حساب المدير: ' + (error?.message || 'خطأ غير معروف'));

    const { error: pe } = await admin.from('profiles').insert({
      id: created.user.id,
      role: 'admin',
      full_name: fullName,
      login_code: code,
      email,
      active: true,
    });
    if (pe) {
      await admin.auth.admin.deleteUser(created.user.id).catch(() => {});
      throw httpError(500, 'تعذر حفظ ملف المدير');
    }

    await logActivity({ id: created.user.id, full_name: fullName, role: 'admin' }, 'setup.init', 'profile', created.user.id, 'تهيئة النظام وإنشاء حساب المدير');
    res.json({ success: true });
  })
);
