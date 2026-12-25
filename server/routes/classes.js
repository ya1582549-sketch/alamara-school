import { Router } from 'express';
import { admin } from '../supabase.js';
import { h, httpError, requireFields, clean, validateGrade, logActivity, broadcast } from '../util.js';
import { accessibleClassIds } from '../access.js';

export const classesRouter = Router();

async function decorateClasses(classes) {
  const ids = classes.map((c) => c.id);
  const tids = [...new Set(classes.map((c) => c.homeroom_teacher_id).filter(Boolean))];
  const [{ data: students }, { data: teachers }] = await Promise.all([
    ids.length ? admin.from('students').select('class_id').in('class_id', ids).eq('status', 'active') : Promise.resolve({ data: [] }),
    tids.length ? admin.from('profiles').select('id, full_name').in('id', tids) : Promise.resolve({ data: [] }),
  ]);
  const counts = new Map();
  (students || []).forEach((s) => counts.set(s.class_id, (counts.get(s.class_id) || 0) + 1));
  const tmap = new Map((teachers || []).map((t) => [t.id, t.full_name]));
  return classes.map((c) => ({
    ...c,
    homeroom: c.homeroom_teacher_id ? { id: c.homeroom_teacher_id, full_name: tmap.get(c.homeroom_teacher_id) || '' } : null,
    students_count: counts.get(c.id) || 0,
  }));
}

classesRouter.get(
  '/',
  h(async (req, res) => {
    if (req.user.role === 'student') throw httpError(403, 'غير مصرح');
    const ids = await accessibleClassIds(req.user);
    let q = admin.from('classes').select('*').order('grade').order('section');
    if (req.user.role === 'teacher') {
      if (!ids.length) return res.json([]);
      q = q.in('id', ids);
    }
    const { data, error } = await q;
    if (error) throw httpError(500, 'تعذر جلب الفصول');
    res.json(await decorateClasses(data || []));
  })
);

classesRouter.post(
  '/',
  h(async (req, res) => {
    const b = req.body || {};
    requireFields(b, ['grade', 'section'], { grade: 'الصف الدراسي', section: 'الشعبة' });
    const grade = validateGrade(b.grade);
    const section = String(b.section).trim().slice(0, 20);
    if (!section) throw httpError(400, 'اسم الشعبة مطلوب');
    let homeroom = b.homeroom_teacher_id || null;
    if (homeroom) {
      const { data: t } = await admin.from('profiles').select('id, role').eq('id', homeroom).maybeSingle();
      if (!t || t.role !== 'teacher') throw httpError(400, 'المعلم المحدد غير موجود');
    }
    const { data: row, error } = await admin
      .from('classes')
      .insert({
        grade,
        section,
        academic_year: clean(b.academic_year, 40) || '1447هـ - 2026م',
        room: clean(b.room, 40),
        homeroom_teacher_id: homeroom,
      })
      .select()
      .single();
    if (error) {
      if (error.code === '23505') throw httpError(409, 'يوجد فصل بهذه الشعبة لنفس الصف في العام الدراسي نفسه');
      throw httpError(500, 'تعذر إنشاء الفصل');
    }
    await logActivity(req.user, 'class.created', 'class', row.id, `إنشاء فصل الصف ${row.grade} - شعبة ${row.section}`);
    broadcast('classes');
    const [decorated] = await decorateClasses([row]);
    res.status(201).json(decorated);
  })
);

classesRouter.patch(
  '/:id',
  h(async (req, res) => {
    const { data: cls } = await admin.from('classes').select('*').eq('id', req.params.id).maybeSingle();
    if (!cls) throw httpError(404, 'الفصل غير موجود');
    const b = req.body || {};
    const patch = {};
    if (b.grade !== undefined) patch.grade = validateGrade(b.grade);
    if (b.section !== undefined) {
      const s = String(b.section).trim().slice(0, 20);
      if (!s) throw httpError(400, 'اسم الشعبة مطلوب');
      patch.section = s;
    }
    if ('academic_year' in b) patch.academic_year = clean(b.academic_year, 40) || cls.academic_year;
    if ('room' in b) patch.room = clean(b.room, 40);
    if ('homeroom_teacher_id' in b) {
      const t = b.homeroom_teacher_id || null;
      if (t) {
        const { data: p } = await admin.from('profiles').select('id, role').eq('id', t).maybeSingle();
        if (!p || p.role !== 'teacher') throw httpError(400, 'المعلم المحدد غير موجود');
      }
      patch.homeroom_teacher_id = t;
    }
    const { data: row, error } = await admin.from('classes').update(patch).eq('id', cls.id).select().single();
    if (error) {
      if (error.code === '23505') throw httpError(409, 'يوجد فصل بهذه الشعبة لنفس الصف');
      throw httpError(500, 'تعذر تحديث الفصل');
    }
    if (patch.grade && patch.grade !== cls.grade) {
      await admin.from('students').update({ grade: patch.grade }).eq('class_id', cls.id);
    }
    await logActivity(req.user, 'class.updated', 'class', cls.id, `تعديل الفصل (الصف ${row.grade} - شعبة ${row.section})`);
    broadcast('classes');
    const [decorated] = await decorateClasses([row]);
    res.json(decorated);
  })
);

classesRouter.delete(
  '/:id',
  h(async (req, res) => {
    const { data: cls } = await admin.from('classes').select('*').eq('id', req.params.id).maybeSingle();
    if (!cls) throw httpError(404, 'الفصل غير موجود');
    const { count } = await admin.from('students').select('id', { count: 'exact', head: true }).eq('class_id', cls.id);
    if ((count || 0) > 0) throw httpError(409, 'لا يمكن حذف فصل يحتوي على طلاب، انقل الطلاب إلى فصل آخر أولاً');
    const { error } = await admin.from('classes').delete().eq('id', cls.id);
    if (error) throw httpError(500, 'تعذر حذف الفصل');
    await logActivity(req.user, 'class.deleted', 'class', cls.id, `حذف فصل الصف ${cls.grade} - شعبة ${cls.section}`);
    broadcast('classes');
    res.json({ success: true });
  })
);
