import { admin } from './supabase.js';
import { httpError } from './util.js';

export const authenticate = async (req, res, next) => {
  try {
    const header = req.headers.authorization || '';
    const token = header.startsWith('Bearer ') ? header.slice(7) : null;
    if (!token) throw httpError(401, 'يجب تسجيل الدخول للمتابعة');

    const { data, error } = await admin.auth.getUser(token);
    if (error || !data?.user) throw httpError(401, 'انتهت صلاحية الجلسة، يرجى تسجيل الدخول مجدداً');

    const { data: profile, error: pe } = await admin
      .from('profiles')
      .select('*')
      .eq('id', data.user.id)
      .maybeSingle();
    if (pe) throw httpError(500, 'تعذر التحقق من الحساب');
    if (!profile) throw httpError(403, 'لا يوجد ملف شخصي مرتبط بهذا الحساب');
    if (profile.active === false) throw httpError(403, 'هذا الحساب موقوف، راجع إدارة المدرسة');

    req.user = profile;
    req.token = token;
    next();
  } catch (e) {
    next(e);
  }
};

export const requireRole = (...roles) => (req, res, next) => {
  if (!req.user) return next(httpError(401, 'يجب تسجيل الدخول'));
  if (!roles.includes(req.user.role)) return next(httpError(403, 'غير مصرح لك بالوصول إلى هذه البيانات'));
  next();
};
