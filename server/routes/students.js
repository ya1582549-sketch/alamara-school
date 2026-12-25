import { Router } from 'express';
import { admin, loginEmail } from '../supabase.js';
import {
  h,
  httpError,
  requireFields,
  clean,
  validateLoginCode,
  validatePassword,
  validateGrade,
  validateDate,
  logActivity,
  broadcast,
  STUDENT_STATUSES,
} from '../util.js';
import { accessibleClassIds, classesMap, getStudentByProfile } from '../access.js';

export const studentsRouter = Router();

async function decorate(students) {
  if (!students.length) return [];
  const cmap = await classesMap();
  const pids = students.map((s) => s.profile_id);
  const { data: profiles } = await admin.from('profiles').select('id, active, login_code, phone').in('id', pids);
  const pmap = new Map((profiles || []).map((p) => [p.id, p]));
  return students.map((s) => {
    const cls = s.class_id ? cmap.get(s.class_id) : null;
    const p = pmap.get(s.profile_id);
    return {
      ...s,
      login_active: p ? p.active !== false : false,
      login_code: p?.login_code || s.student_number,
      class: cls ? { id: cls.id, grade: cls.grade, section: cls.section } : null,
    };
  });
}

studentsRouter.get(
  '/',
  h(async (req, res) => {
    if (req.user.role === 'student') throw httpError(403, 'غير مصرح لك بالوصول إلى قائمة الطلاب');
    const { grade, class_id, status, search } = req.query;
    let q = admin.from('students').select('*').order('full_name');
    if (req.user.role === 'teacher') {
      const ids = await accessibleClassIds(req.user);
      if (!ids.length) return res.json([]);
      q = q.in('class_id', ids);
    }
    if (class_id) q = q.eq('class_id', String(class_id));
    if (grade) q = q.eq('grade', validateGrade(grade));
    if (status) q = q.eq('status', String(status));
    const { data, error } = await q;
    if (error) throw httpError(500, 'تعذر جلب الطلاب');
    let rows = await decorate(data || []);
    if (search) {
      const s = String(search).trim().toLowerCase();
      rows = rows.filter(
        (r) =>
          r.full_name.toLowerCase().includes(s) ||
          String(r.student_number).toLowerCase().includes(s) ||
          String(r.guardian_name || '').toLowerCase().includes(s)
      );
    }
    res.json(rows);
  })
);

studentsRouter.get(
  '/:id',
  h(async (req, res) => {
    const { data: st } = await admin.from('students').select('*').eq('id', req.params.id).maybeSingle();
    if (!st) throw httpError(404, 'الطالب غير موجود');
    if (req.user.role === 'student') {
      if (st.profile_id !== req.user.id) throw httpError(403, 'غير مصرح لك بالوصول إلى بيانات هذا الطالب');
    } else if (req.user.role === 'teacher') {
      const ids = await accessibleClassIds(req.user);
      if (!st.class_id || !ids.includes(st.class_id)) throw httpError(403, 'غير مصرح لك بالوصول إلى هذا الطالب');
    }
    const [row] = await decorate([st]);
    const { data: transfers } = await admin
      .from('class_transfers')
      .select('*')
      .eq('student_id', st.id)
      .order('created_at', { ascending: false });
    const cmap = await classesMap();
    res.json({
      ...row,
      transfers: (transfers || []).map((t) => ({
        ...t,
        from_class: t.from_class_id ? cmap.get(t.from_class_id) || null : null,
        to_class: t.to_class_id ? cmap.get(t.to_class_id) || null : null,
      })),
    });
  })
);

// إنشاء حساب طالب (المدير فقط): رقم الطالب وكلمة المرور يدوياً
studentsRouter.post(
  '/',
  h(async (req, res) => {
    if (req.user.role !== 'admin') throw httpError(403, 'إنشاء الطلاب متاح للمدير فقط');
    const b = req.body || {};
    requireFields(b, ['full_name', 'student_number', 'password', 'grade'], {
      full_name: 'اسم الطالب',
      student_number: 'رقم الطالب',
      password: 'كلمة المرور',
      grade: 'الصف الدراسي',
    });
    const code = validateLoginCode(b.student_number);
    const password = validatePassword(b.password);
    const grade = validateGrade(b.grade);
    const fullName = String(b.full_name).trim().slice(0, 120);
    const status = b.status && STUDENT_STATUSES.includes(b.status) ? b.status : 'active';

    let classId = b.class_id || null;
    if (classId) {
      const { data: cls } = await admin.from('classes').select('*').eq('id', classId).maybeSingle();
      if (!cls) throw httpError(400, 'الفصل المحدد غير موجود');
      if (cls.grade !== grade) throw httpError(400, 'الفصل المحدد لا يتبع للصف الدراسي');
    }

    const { data: exists } = await admin.from('profiles').select('id').eq('login_code', code).maybeSingle();
    if (exists) throw httpError(409, 'رقم الطالب مستخدم مسبقاً، اختر رقماً آخر');

    const email = loginEmail(code);
    const { data: created, error: ce } = await admin.auth.admin.createUser({
      email,
      password,
      email_confirm: true,
      user_metadata: { full_name: fullName, role: 'student' },
    });
    if (ce || !created?.user) {
      const msg = /already|registered|exists/i.test(ce?.message || '')
        ? 'رقم الطالب مستخدم مسبقاً، اختر رقماً آخر'
        : 'تعذر إنشاء حساب الدخول: ' + (ce?.message || 'خطأ غير معروف');
      throw httpError(400, msg);
    }

    let profileId = created.user.id;
    try {
      const { error: pe } = await admin.from('profiles').insert({
        id: profileId,
        role: 'student',
        full_name: fullName,
        login_code: code,
        email,
        phone: clean(b.phone, 30),
        active: true,
      });
      if (pe) throw pe;

      const { data: student, error: se } = await admin
        .from('students')
        .insert({
          profile_id: profileId,
          student_number: code,
          full_name: fullName,
          grade,
          class_id: classId,
          guardian_name: clean(b.guardian_name, 120),
          guardian_phone: clean(b.guardian_phone, 30),
          guardian_relation: clean(b.guardian_relation, 40),
          birth_date: b.birth_date ? validateDate(b.birth_date, 'تاريخ الميلاد') : null,
          address: clean(b.address, 250),
          notes: clean(b.notes, 500),
          status,
        })
        .select()
        .single();
      if (se) throw se;

      const [row] = await decorate([student]);
      await logActivity(req.user, 'student.created', 'student', student.id, `إنشاء حساب الطالب ${fullName} (رقم ${code})`, {
        grade,
        class_id: classId,
      });
      broadcast('students', { class_id: classId });
      res.status(201).json(row);
    } catch (e) {
      await admin.auth.admin.deleteUser(profileId).catch(() => {});
      throw httpError(500, 'تعذر حفظ بيانات الطالب: ' + (e?.message || 'خطأ'));
    }
  })
);

studentsRouter.patch(
  '/:id',
  h(async (req, res) => {
    if (req.user.role !== 'admin') throw httpError(403, 'تعديل بيانات الطلاب متاح للمدير فقط');
    const { data: st } = await admin.from('students').select('*').eq('id', req.params.id).maybeSingle();
    if (!st) throw httpError(404, 'الطالب غير موجود');
    const b = req.body || {};
    const patch = { updated_at: new Date().toISOString() };
    const changes = [];

    if (b.full_name !== undefined) {
      const n = String(b.full_name).trim().slice(0, 120);
      if (!n) throw httpError(400, 'اسم الطالب مطلوب');
      patch.full_name = n;
      changes.push('الاسم');
    }
    const mapClean = {
      guardian_name: ['guardian_name', 120],
      guardian_phone: ['guardian_phone', 30],
      guardian_relation: ['guardian_relation', 40],
      address: ['address', 250],
      notes: ['notes', 500],
    };
    for (const [key, [col, max]] of Object.entries(mapClean)) {
      if (key in b) {
        patch[col] = clean(b[key], max);
        changes.push(key);
      }
    }
    if ('birth_date' in b) {
      patch.birth_date = b.birth_date ? validateDate(b.birth_date, 'تاريخ الميلاد') : null;
      changes.push('تاريخ الميلاد');
    }
    if (b.status !== undefined) {
      if (!STUDENT_STATUSES.includes(b.status)) throw httpError(400, 'حالة الطالب غير صحيحة');
      patch.status = b.status;
      changes.push('الحالة');
    }

    const targetGrade = b.grade !== undefined ? validateGrade(b.grade) : st.grade;
    const targetClassId = 'class_id' in b ? b.class_id || null : st.class_id;
    if (targetClassId) {
      const { data: cls } = await admin.from('classes').select('*').eq('id', targetClassId).maybeSingle();
      if (!cls) throw httpError(400, 'الفصل المحدد غير موجود');
      if (cls.grade !== targetGrade) throw httpError(400, 'الفصل المحدد لا يتبع للصف الدراسي');
    }
    if (targetGrade !== st.grade) {
      patch.grade = targetGrade;
      changes.push('الصف');
    }
    const classChanged = targetClassId !== st.class_id;
    if (classChanged) {
      patch.class_id = targetClassId;
      changes.push('الفصل');
    }

    const { data: updated, error } = await admin.from('students').update(patch).eq('id', st.id).select().single();
    if (error) throw httpError(500, 'تعذر تحديث بيانات الطالب');

    if (classChanged) {
      await admin.from('class_transfers').insert({
        student_id: st.id,
        from_class_id: st.class_id,
        to_class_id: targetClassId,
        reason: clean(b.transfer_reason, 250) || 'تعديل الفصل من قبل الإدارة',
        transferred_by: req.user.id,
      });
    }

    const profilePatch = {};
    if (patch.full_name) profilePatch.full_name = patch.full_name;
    if ('phone' in b) profilePatch.phone = clean(b.phone, 30);
    if (b.active !== undefined) profilePatch.active = Boolean(b.active);
    if (Object.keys(profilePatch).length) {
      await admin.from('profiles').update(profilePatch).eq('id', st.profile_id);
      if ('active' in profilePatch) changes.push('حالة الدخول');
    }

    const [row] = await decorate([updated]);
    await logActivity(
      req.user,
      classChanged ? 'student.transferred' : 'student.updated',
      'student',
      st.id,
      `تعديل بيانات الطالب ${updated.full_name}${classChanged ? ' (نقل بين الفصول)' : ''}`,
      { changes }
    );
    broadcast('students', { class_id: targetClassId, from_class_id: st.class_id });
    res.json(row);
  })
);

studentsRouter.post(
  '/:id/transfer',
  h(async (req, res) => {
    if (req.user.role !== 'admin') throw httpError(403, 'نقل الطلاب متاح للمدير فقط');
    const { data: st } = await admin.from('students').select('*').eq('id', req.params.id).maybeSingle();
    if (!st) throw httpError(404, 'الطالب غير موجود');
    const toClassId = req.body?.to_class_id;
    if (!toClassId) throw httpError(400, 'الفصل الجديد مطلوب');
    if (toClassId === st.class_id) throw httpError(400, 'الطالب موجود في هذا الفصل بالفعل');
    const { data: cls } = await admin.from('classes').select('*').eq('id', toClassId).maybeSingle();
    if (!cls) throw httpError(400, 'الفصل الجديد غير موجود');

    const { data: updated, error } = await admin
      .from('students')
      .update({ class_id: cls.id, grade: cls.grade, updated_at: new Date().toISOString() })
      .eq('id', st.id)
      .select()
      .single();
    if (error) throw httpError(500, 'تعذر نقل الطالب');

    await admin.from('class_transfers').insert({
      student_id: st.id,
      from_class_id: st.class_id,
      to_class_id: cls.id,
      reason: clean(req.body?.reason, 250) || 'نقل من قبل الإدارة',
      transferred_by: req.user.id,
    });
    const cmap = await classesMap();
    const fromC = st.class_id ? cmap.get(st.class_id) : null;
    await logActivity(
      req.user,
      'student.transferred',
      'student',
      st.id,
      `نقل الطالب ${st.full_name} من ${fromC ? `الصف ${fromC.grade} - ${fromC.section}` : 'بدون فصل'} إلى الصف ${cls.grade} - ${cls.section}`,
      { from_class_id: st.class_id, to_class_id: cls.id }
    );
    const [row] = await decorate([updated]);
    broadcast('students', { class_id: cls.id, from_class_id: st.class_id });
    res.json(row);
  })
);

studentsRouter.post(
  '/:id/password',
  h(async (req, res) => {
    if (req.user.role !== 'admin') throw httpError(403, 'تغيير كلمة المرور متاح للمدير فقط');
    const { data: st } = await admin.from('students').select('*').eq('id', req.params.id).maybeSingle();
    if (!st) throw httpError(404, 'الطالب غير موجود');
    const password = validatePassword(req.body?.password);
    const { error } = await admin.auth.admin.updateUserById(st.profile_id, { password });
    if (error) throw httpError(400, 'تعذر تغيير كلمة المرور: ' + error.message);
    await logActivity(req.user, 'student.password_reset', 'student', st.id, `تعيين كلمة مرور جديدة للطالب ${st.full_name}`);
    broadcast('students', { class_id: st.class_id });
    res.json({ success: true });
  })
);

studentsRouter.post(
  '/:id/number',
  h(async (req, res) => {
    if (req.user.role !== 'admin') throw httpError(403, 'تغيير رقم الطالب متاح للمدير فقط');
    const { data: st } = await admin.from('students').select('*').eq('id', req.params.id).maybeSingle();
    if (!st) throw httpError(404, 'الطالب غير موجود');
    const code = validateLoginCode(req.body?.student_number);
    if (code === st.student_number) return res.json({ success: true });
    const { data: exists } = await admin.from('profiles').select('id').eq('login_code', code).maybeSingle();
    if (exists) throw httpError(409, 'رقم الطالب مستخدم مسبقاً');
    const email = loginEmail(code);
    const { error } = await admin.auth.admin.updateUserById(st.profile_id, { email, email_confirm: true });
    if (error) throw httpError(400, 'تعذر تحديث رقم الدخول: ' + error.message);
    await admin.from('profiles').update({ login_code: code, email }).eq('id', st.profile_id);
    await admin.from('students').update({ student_number: code, updated_at: new Date().toISOString() }).eq('id', st.id);
    await logActivity(req.user, 'student.number_changed', 'student', st.id, `تغيير رقم الطالب ${st.full_name} من ${st.student_number} إلى ${code}`, {
      old_number: st.student_number,
      new_number: code,
    });
    broadcast('students', { class_id: st.class_id });
    res.json({ success: true });
  })
);

studentsRouter.delete(
  '/:id',
  h(async (req, res) => {
    if (req.user.role !== 'admin') throw httpError(403, 'حذف الطلاب متاح للمدير فقط');
    const { data: st } = await admin.from('students').select('*').eq('id', req.params.id).maybeSingle();
    if (!st) throw httpError(404, 'الطالب غير موجود');
    const { error } = await admin.auth.admin.deleteUser(st.profile_id);
    if (error) throw httpError(400, 'تعذر حذف حساب الطالب: ' + error.message);
    await logActivity(req.user, 'student.deleted', 'student', st.id, `حذف الطالب ${st.full_name} (رقم ${st.student_number})`, {
      student_number: st.student_number,
      grade: st.grade,
    });
    broadcast('students', { class_id: st.class_id });
    res.json({ success: true });
  })
);
