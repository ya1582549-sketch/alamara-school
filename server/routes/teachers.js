import { Router } from 'express';
import { admin, loginEmail } from '../supabase.js';
import {
  h,
  httpError,
  requireFields,
  clean,
  validateLoginCode,
  validatePassword,
  validateDate,
  logActivity,
  broadcast,
} from '../util.js';
import { classesMap } from '../access.js';

export const teachersRouter = Router();
export const teachingRouter = Router();

async function listTeachers() {
  const { data: rows, error } = await admin.from('teachers').select('*').order('created_at', { ascending: false });
  if (error) throw httpError(500, 'تعذر جلب المعلمين');
  const pids = (rows || []).map((t) => t.profile_id);
  const [{ data: profiles }, { data: assigns }, cmap] = await Promise.all([
    pids.length ? admin.from('profiles').select('id, full_name, login_code, phone, active').in('id', pids) : Promise.resolve({ data: [] }),
    admin.from('teaching_assignments').select('*'),
    classesMap(),
  ]);
  const pmap = new Map((profiles || []).map((p) => [p.id, p]));
  const amap = new Map();
  (assigns || []).forEach((a) => {
    const arr = amap.get(a.teacher_id) || [];
    const c = cmap.get(a.class_id);
    arr.push({ id: a.id, class_id: a.class_id, subject: a.subject, class: c ? { id: c.id, grade: c.grade, section: c.section } : null });
    amap.set(a.teacher_id, arr);
  });
  return (rows || []).map((t) => {
    const p = pmap.get(t.profile_id);
    return {
      ...t,
      profile: p ? { id: p.id, full_name: p.full_name, login_code: p.login_code, phone: p.phone, active: p.active !== false } : null,
      assignments: amap.get(t.profile_id) || [],
    };
  });
}

teachersRouter.get(
  '/',
  h(async (req, res) => {
    res.json(await listTeachers());
  })
);

teachersRouter.post(
  '/',
  h(async (req, res) => {
    const b = req.body || {};
    requireFields(b, ['full_name', 'login_code', 'password'], {
      full_name: 'اسم المعلم',
      login_code: 'اسم المستخدم',
      password: 'كلمة المرور',
    });
    const code = validateLoginCode(b.login_code);
    const password = validatePassword(b.password);
    const fullName = String(b.full_name).trim().slice(0, 120);

    const { data: exists } = await admin.from('profiles').select('id').eq('login_code', code).maybeSingle();
    if (exists) throw httpError(409, 'اسم المستخدم مستخدم مسبقاً');

    const email = loginEmail(code);
    const { data: created, error: ce } = await admin.auth.admin.createUser({
      email,
      password,
      email_confirm: true,
      user_metadata: { full_name: fullName, role: 'teacher' },
    });
    if (ce || !created?.user) throw httpError(400, 'تعذر إنشاء حساب المعلم: ' + (ce?.message || 'خطأ غير معروف'));
    const profileId = created.user.id;

    try {
      const { error: pe } = await admin.from('profiles').insert({
        id: profileId,
        role: 'teacher',
        full_name: fullName,
        login_code: code,
        email,
        phone: clean(b.phone, 30),
        active: true,
      });
      if (pe) throw pe;
      const { error: te } = await admin.from('teachers').insert({
        profile_id: profileId,
        specialization: clean(b.specialization, 120),
        qualification: clean(b.qualification, 120),
        hire_date: b.hire_date ? validateDate(b.hire_date, 'تاريخ التعيين') : null,
        notes: clean(b.notes, 500),
      });
      if (te) throw te;
      await logActivity(req.user, 'teacher.created', 'teacher', profileId, `إنشاء حساب المعلم ${fullName}`);
      broadcast('teachers');
      const all = await listTeachers();
      res.status(201).json(all.find((t) => t.profile_id === profileId) || null);
    } catch (e) {
      await admin.auth.admin.deleteUser(profileId).catch(() => {});
      throw httpError(500, 'تعذر حفظ بيانات المعلم: ' + (e?.message || 'خطأ'));
    }
  })
);

teachersRouter.patch(
  '/:id',
  h(async (req, res) => {
    const { data: t } = await admin.from('teachers').select('*').eq('id', req.params.id).maybeSingle();
    if (!t) throw httpError(404, 'المعلم غير موجود');
    const b = req.body || {};
    const patch = {};
    if ('specialization' in b) patch.specialization = clean(b.specialization, 120);
    if ('qualification' in b) patch.qualification = clean(b.qualification, 120);
    if ('notes' in b) patch.notes = clean(b.notes, 500);
    if ('hire_date' in b) patch.hire_date = b.hire_date ? validateDate(b.hire_date, 'تاريخ التعيين') : null;
    if (Object.keys(patch).length) {
      const { error } = await admin.from('teachers').update(patch).eq('id', t.id);
      if (error) throw httpError(500, 'تعذر تحديث بيانات المعلم');
    }
    const profilePatch = {};
    if (b.full_name !== undefined) {
      const n = String(b.full_name).trim().slice(0, 120);
      if (!n) throw httpError(400, 'اسم المعلم مطلوب');
      profilePatch.full_name = n;
    }
    if ('phone' in b) profilePatch.phone = clean(b.phone, 30);
    if (b.active !== undefined) profilePatch.active = Boolean(b.active);
    if (Object.keys(profilePatch).length) {
      const { error } = await admin.from('profiles').update(profilePatch).eq('id', t.profile_id);
      if (error) throw httpError(500, 'تعذر تحديث حساب المعلم');
    }
    await logActivity(req.user, 'teacher.updated', 'teacher', t.profile_id, `تعديل بيانات المعلم ${profilePatch.full_name || ''}`.trim());
    broadcast('teachers');
    const all = await listTeachers();
    res.json(all.find((x) => x.id === t.id) || null);
  })
);

teachersRouter.post(
  '/:id/password',
  h(async (req, res) => {
    const { data: t } = await admin.from('teachers').select('*').eq('id', req.params.id).maybeSingle();
    if (!t) throw httpError(404, 'المعلم غير موجود');
    const password = validatePassword(req.body?.password);
    const { error } = await admin.auth.admin.updateUserById(t.profile_id, { password });
    if (error) throw httpError(400, 'تعذر تغيير كلمة المرور: ' + error.message);
    await logActivity(req.user, 'teacher.password_reset', 'teacher', t.profile_id, 'تعيين كلمة مرور جديدة للمعلم');
    broadcast('teachers');
    res.json({ success: true });
  })
);

teachersRouter.delete(
  '/:id',
  h(async (req, res) => {
    const { data: t } = await admin.from('teachers').select('*').eq('id', req.params.id).maybeSingle();
    if (!t) throw httpError(404, 'المعلم غير موجود');
    const { data: p } = await admin.from('profiles').select('full_name').eq('id', t.profile_id).maybeSingle();
    const { error } = await admin.auth.admin.deleteUser(t.profile_id);
    if (error) throw httpError(400, 'تعذر حذف حساب المعلم: ' + error.message);
    await admin.from('classes').update({ homeroom_teacher_id: null }).eq('homeroom_teacher_id', t.profile_id);
    await logActivity(req.user, 'teacher.deleted', 'teacher', t.profile_id, `حذف حساب المعلم ${p?.full_name || ''}`.trim());
    broadcast('teachers');
    res.json({ success: true });
  })
);

// ---------- إسناد المعلمين للفصول والمواد ----------
teachingRouter.post(
  '/',
  h(async (req, res) => {
    const b = req.body || {};
    requireFields(b, ['teacher_id', 'class_id', 'subject'], {
      teacher_id: 'المعلم',
      class_id: 'الفصل',
      subject: 'المادة',
    });
    const [{ data: teacher }, { data: cls }] = await Promise.all([
      admin.from('profiles').select('id, full_name, role').eq('id', b.teacher_id).maybeSingle(),
      admin.from('classes').select('id').eq('id', b.class_id).maybeSingle(),
    ]);
    if (!teacher || teacher.role !== 'teacher') throw httpError(400, 'المعلم المحدد غير موجود');
    if (!cls) throw httpError(400, 'الفصل المحدد غير موجود');
    const { data: row, error } = await admin
      .from('teaching_assignments')
      .insert({ teacher_id: b.teacher_id, class_id: b.class_id, subject: String(b.subject).trim().slice(0, 80) })
      .select()
      .single();
    if (error) {
      if (error.code === '23505') throw httpError(409, 'هذا الإسناد موجود مسبقاً');
      throw httpError(500, 'تعذر حفظ الإسناد');
    }
    await logActivity(req.user, 'teaching.assigned', 'teaching_assignment', row.id, `إسناد المعلم ${teacher.full_name} لمادة ${row.subject}`);
    broadcast('classes');
    res.status(201).json(row);
  })
);

teachingRouter.delete(
  '/:id',
  h(async (req, res) => {
    const { data: row } = await admin.from('teaching_assignments').select('*').eq('id', req.params.id).maybeSingle();
    if (!row) throw httpError(404, 'الإسناد غير موجود');
    await admin.from('teaching_assignments').delete().eq('id', row.id);
    await logActivity(req.user, 'teaching.unassigned', 'teaching_assignment', row.id, `إلغاء إسناد مادة ${row.subject}`);
    broadcast('classes');
    res.json({ success: true });
  })
);
