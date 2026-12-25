import { Router } from 'express';
import { admin } from '../supabase.js';
import { h, httpError, requireFields, clean, validateDate, logActivity, broadcast } from '../util.js';
import { accessibleClassIds, assertClassAccess, classesMap, requireStudent } from '../access.js';

export const assignmentsRouter = Router();

async function decorate(rows, role, studentId) {
  if (!rows.length) return [];
  const ids = rows.map((a) => a.id);
  const tids = [...new Set(rows.map((a) => a.teacher_id).filter(Boolean))];
  const [{ data: subs }, { data: teachers }, cmap] = await Promise.all([
    admin.from('assignment_submissions').select('assignment_id, student_id, status, delivered_at').in('assignment_id', ids),
    tids.length ? admin.from('profiles').select('id, full_name').in('id', tids) : Promise.resolve({ data: [] }),
    classesMap(),
  ]);
  const tmap = new Map((teachers || []).map((t) => [t.id, t.full_name]));
  const countMap = new Map();
  const mine = new Map();
  (subs || []).forEach((s) => {
    if (role === 'student') {
      if (s.student_id === studentId) mine.set(s.assignment_id, s);
    } else {
      countMap.set(s.assignment_id, (countMap.get(s.assignment_id) || 0) + 1);
    }
  });
  return rows.map((a) => {
    const c = cmap.get(a.class_id);
    const out = {
      ...a,
      class: c ? { id: c.id, grade: c.grade, section: c.section } : null,
      teacher_name: tmap.get(a.teacher_id) || null,
    };
    if (role === 'student') {
      const s = mine.get(a.id);
      out.submission = s ? { status: s.status, delivered_at: s.delivered_at } : null;
    } else {
      out.submissions_count = countMap.get(a.id) || 0;
    }
    return out;
  });
}

assignmentsRouter.get(
  '/',
  h(async (req, res) => {
    if (req.user.role === 'student') {
      const student = await requireStudent(req);
      if (!student.class_id) return res.json([]);
      const { data, error } = await admin
        .from('assignments')
        .select('*')
        .eq('class_id', student.class_id)
        .order('created_at', { ascending: false });
      if (error) throw httpError(500, 'تعذر جلب الواجبات');
      return res.json(await decorate(data || [], 'student', student.id));
    }
    const ids = await accessibleClassIds(req.user);
    if (!ids.length) return res.json([]);
    let q = admin.from('assignments').select('*').in('class_id', ids).order('created_at', { ascending: false });
    if (req.query.class_id) q = q.eq('class_id', String(req.query.class_id));
    const { data, error } = await q;
    if (error) throw httpError(500, 'تعذر جلب الواجبات');
    res.json(await decorate(data || [], req.user.role, null));
  })
);

assignmentsRouter.post(
  '/',
  h(async (req, res) => {
    const b = req.body || {};
    requireFields(b, ['title', 'subject', 'class_id'], {
      title: 'عنوان الواجب',
      subject: 'المادة',
      class_id: 'الفصل',
    });
    await assertClassAccess(req.user, b.class_id);
    const { data: row, error } = await admin
      .from('assignments')
      .insert({
        title: String(b.title).trim().slice(0, 150),
        description: clean(b.description, 1500),
        class_id: b.class_id,
        subject: String(b.subject).trim().slice(0, 80),
        teacher_id: req.user.id,
        due_date: b.due_date ? validateDate(b.due_date, 'تاريخ التسليم') : null,
      })
      .select()
      .single();
    if (error) throw httpError(500, 'تعذر إنشاء الواجب');
    await logActivity(req.user, 'assignment.created', 'assignment', row.id, `إنشاء واجب "${row.title}" - ${row.subject}`);
    broadcast('assignments', { class_id: row.class_id });
    const [decorated] = await decorate([row], req.user.role, null);
    res.status(201).json(decorated);
  })
);

assignmentsRouter.patch(
  '/:id',
  h(async (req, res) => {
    const { data: a } = await admin.from('assignments').select('*').eq('id', req.params.id).maybeSingle();
    if (!a) throw httpError(404, 'الواجب غير موجود');
    await assertClassAccess(req.user, a.class_id);
    if (req.user.role === 'teacher' && a.teacher_id !== req.user.id) throw httpError(403, 'يمكنك تعديل واجباتك فقط');
    const b = req.body || {};
    const patch = {};
    if (b.title !== undefined) {
      const t = String(b.title).trim().slice(0, 150);
      if (!t) throw httpError(400, 'عنوان الواجب مطلوب');
      patch.title = t;
    }
    if ('description' in b) patch.description = clean(b.description, 1500);
    if (b.subject !== undefined) patch.subject = String(b.subject).trim().slice(0, 80);
    if ('due_date' in b) patch.due_date = b.due_date ? validateDate(b.due_date, 'تاريخ التسليم') : null;
    if ('class_id' in b && b.class_id !== a.class_id) {
      await assertClassAccess(req.user, b.class_id);
      patch.class_id = b.class_id;
    }
    const { data: row, error } = await admin.from('assignments').update(patch).eq('id', a.id).select().single();
    if (error) throw httpError(500, 'تعذر تحديث الواجب');
    await logActivity(req.user, 'assignment.updated', 'assignment', a.id, `تعديل الواجب "${row.title}"`);
    broadcast('assignments', { class_id: row.class_id });
    const [decorated] = await decorate([row], req.user.role, null);
    res.json(decorated);
  })
);

assignmentsRouter.delete(
  '/:id',
  h(async (req, res) => {
    const { data: a } = await admin.from('assignments').select('*').eq('id', req.params.id).maybeSingle();
    if (!a) throw httpError(404, 'الواجب غير موجود');
    await assertClassAccess(req.user, a.class_id);
    if (req.user.role === 'teacher' && a.teacher_id !== req.user.id) throw httpError(403, 'يمكنك حذف واجباتك فقط');
    const { error } = await admin.from('assignments').delete().eq('id', a.id);
    if (error) throw httpError(500, 'تعذر حذف الواجب');
    await logActivity(req.user, 'assignment.deleted', 'assignment', a.id, `حذف الواجب "${a.title}"`);
    broadcast('assignments', { class_id: a.class_id });
    res.json({ success: true });
  })
);

// تسليم الطالب لواجبه
assignmentsRouter.post(
  '/:id/submit',
  h(async (req, res) => {
    if (req.user.role !== 'student') throw httpError(403, 'هذا الإجراء متاح للطلاب فقط');
    const student = await requireStudent(req);
    const { data: a } = await admin.from('assignments').select('*').eq('id', req.params.id).maybeSingle();
    if (!a) throw httpError(404, 'الواجب غير موجود');
    if (a.class_id !== student.class_id) throw httpError(403, 'هذا الواجب ليس لفصلك');
    const { error } = await admin
      .from('assignment_submissions')
      .upsert(
        { assignment_id: a.id, student_id: student.id, status: 'submitted', delivered_at: new Date().toISOString() },
        { onConflict: 'assignment_id,student_id' }
      );
    if (error) throw httpError(500, 'تعذر تسجيل التسليم');
    await logActivity(req.user, 'assignment.submitted', 'assignment', a.id, `تسليم الطالب ${student.full_name} واجب "${a.title}"`);
    broadcast('assignments', { class_id: a.class_id });
    res.json({ success: true });
  })
);

// عرض حالة التسليم لطلاب الفصل (للمعلم والمدير)
assignmentsRouter.get(
  '/:id/submissions',
  h(async (req, res) => {
    if (req.user.role === 'student') throw httpError(403, 'غير مصرح');
    const { data: a } = await admin.from('assignments').select('*').eq('id', req.params.id).maybeSingle();
    if (!a) throw httpError(404, 'الواجب غير موجود');
    await assertClassAccess(req.user, a.class_id);
    const [{ data: students }, { data: subs }] = await Promise.all([
      admin.from('students').select('id, full_name, student_number').eq('class_id', a.class_id).order('full_name'),
      admin.from('assignment_submissions').select('student_id, status, delivered_at').eq('assignment_id', a.id),
    ]);
    const smap = new Map((subs || []).map((s) => [s.student_id, s]));
    res.json({
      assignment: a,
      students: (students || []).map((s) => {
        const sub = smap.get(s.id);
        return {
          student_id: s.id,
          full_name: s.full_name,
          student_number: s.student_number,
          status: sub ? sub.status : null,
          delivered_at: sub ? sub.delivered_at : null,
        };
      }),
    });
  })
);
