import { Router } from 'express';
import { admin, authClient, isConfigured, loginEmail } from '../supabase.js';
import { authenticate } from '../auth.js';
import { h, httpError, logActivity } from '../util.js';
import { getStudentByProfile } from '../access.js';

export const authRouter = Router();

const ROLE_LABELS = { admin: 'مدير', teacher: 'معلم', student: 'طالب' };

export function publicUser(p) {
  return {
    id: p.id,
    role: p.role,
    full_name: p.full_name,
    login_code: p.login_code,
    phone: p.phone || null,
    active: p.active !== false,
  };
}

authRouter.post(
  '/login',
  h(async (req, res) => {
    if (!isConfigured) throw httpError(503, 'لم يتم ربط قاعدة البيانات بعد');
    const { role, login_code, password } = req.body || {};
    if (!['admin', 'teacher', 'student'].includes(role)) throw httpError(400, 'نوع الحساب غير صحيح');
    const code = String(login_code || '').trim();
    if (!code || !password) throw httpError(400, 'يرجى إدخال الرقم/اسم المستخدم وكلمة المرور');

    const generic = 'البيانات غير صحيحة، تأكد من نوع الحساب والرقم وكلمة المرور';
    const { data: profile } = await admin
      .from('profiles')
      .select('*')
      .eq('login_code', code)
      .eq('role', role)
      .maybeSingle();
    if (!profile) throw httpError(401, generic);
    if (profile.active === false) throw httpError(403, 'هذا الحساب موقوف، راجع إدارة المدرسة');

    const { data: signIn, error } = await authClient.auth.signInWithPassword({
      email: profile.email || loginEmail(code),
      password: String(password),
    });
    if (error || !signIn?.session) throw httpError(401, generic);

    await logActivity(profile, 'auth.login', 'profile', profile.id, `تسجيل دخول (${ROLE_LABELS[role] || role})`);

    res.json({
      token: signIn.session.access_token,
      refresh_token: signIn.session.refresh_token,
      expires_at: signIn.session.expires_at,
      user: publicUser(profile),
    });
  })
);

authRouter.post(
  '/refresh',
  h(async (req, res) => {
    if (!isConfigured) throw httpError(503, 'لم يتم ربط قاعدة البيانات بعد');
    const rt = req.body?.refresh_token;
    if (!rt) throw httpError(400, 'رمز التجديد مفقود');
    const { data, error } = await authClient.auth.refreshSession({ refresh_token: String(rt) });
    if (error || !data?.session) throw httpError(401, 'انتهت صلاحية الجلسة، يرجى تسجيل الدخول مجدداً');
    res.json({
      token: data.session.access_token,
      refresh_token: data.session.refresh_token,
      expires_at: data.session.expires_at,
    });
  })
);

authRouter.get(
  '/me',
  authenticate,
  h(async (req, res) => {
    const out = { user: publicUser(req.user), student: null };
    if (req.user.role === 'student') {
      out.student = await getStudentByProfile(req.user.id);
    }
    res.json(out);
  })
);
