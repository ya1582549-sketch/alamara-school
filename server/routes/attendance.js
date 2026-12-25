import { Router } from 'express';
import { admin } from '../supabase.js';
import { h, httpError, clean, validateDate, logActivity, broadcast, ATT_STATUSES } from '../util.js';
import { assertClassAccess, classesMap, requireStudent } from '../access.js';

export const attendanceRouter = Router();

function todayISO() {
  return new Date().toISOString().slice(0, 10);
}

attendanceRouter.get(
  '/',
  h(async (req, res) => {
    if (req.user.role === 'student') throw httpError(403, 'غير مصرح لك بالوصول إلى حضور الطلاب');
    const classId = req.query.class_id;
    if (!classId) throw httpError(400, 'الفصل مطلوب');
    const date = validateDate(req.query.date || todayISO(), 'التاريخ');
    const cls = await assertClassAccess(req.user, String(classId));
    const [{ data: students }, { data: records }, cmap] = await Promise.all([
      admin.from('students').select('id, full_name, student_number').eq('class_id', cls.id).eq('status', 'active').order('full_name'),
      admin.from('attendance').select('student_id, status, note').eq('class_id', cls.id).eq('date', date),
      classesMap(),
    ]);
    const rmap = new Map((records || []).map((r) => [r.student_id, r]));
    const c = cmap.get(cls.id);
    res.json({
      class_id: cls.id,
      class: c ? { id: c.id, grade: c.grade, section: c.section } : null,
      date,
      recorded: (records || []).length > 0,
      students: (students || []).map((s) => {
        const r = rmap.get(s.id);
        return {
          student_id: s.id,
          full_name: s.full_name,
          student_number: s.student_number,
          status: r ? r.status : null,
          note: r ? r.note : null,
        };
      }),
    });
  })
);

attendanceRouter.post(
  '/',
  h(async (req, res) => {
    if (req.user.role === 'student') throw httpError(403, 'غير مصرح');
    const b = req.body || {};
    const date = validateDate(b.date, 'التاريخ');
    const cls = await assertClassAccess(req.user, b.class_id);
    if (!Array.isArray(b.records) || !b.records.length) throw httpError(400, 'لا توجد سجلات حضور للحفظ');
    const { data: students } = await admin.from('students').select('id').eq('class_id', cls.id).eq('status', 'active');
    const validIds = new Set((students || []).map((s) => s.id));
    const rows = b.records
      .filter((r) => r && validIds.has(r.student_id) && ATT_STATUSES.includes(r.status))
      .map((r) => ({
        student_id: r.student_id,
        class_id: cls.id,
        date,
        status: r.status,
        note: clean(r.note, 200),
        recorded_by: req.user.id,
      }));
    if (!rows.length) throw httpError(400, 'لا توجد سجلات صالحة للحفظ');
    const { error } = await admin.from('attendance').upsert(rows, { onConflict: 'student_id,date' });
    if (error) throw httpError(500, 'تعذر حفظ الحضور');
    await logActivity(
      req.user,
      'attendance.saved',
      'attendance',
      cls.id,
      `تسجيل حضور فصل الصف ${cls.grade} - شعبة ${cls.section} بتاريخ ${date} (${rows.length} طالب)`,
      { class_id: cls.id, date, count: rows.length }
    );
    broadcast('attendance', { class_id: cls.id, date });
    res.json({ success: true, saved: rows.length });
  })
);

attendanceRouter.get(
  '/me',
  h(async (req, res) => {
    if (req.user.role !== 'student') throw httpError(403, 'هذا المسار للطلاب فقط');
    const student = await requireStudent(req);
    const { data, error } = await admin
      .from('attendance')
      .select('id, date, status, note')
      .eq('student_id', student.id)
      .order('date', { ascending: false })
      .limit(365);
    if (error) throw httpError(500, 'تعذر جلب سجل الحضور');
    const rows = data || [];
    const summary = { present: 0, absent: 0, late: 0, excused: 0, total: rows.length };
    rows.forEach((r) => {
      if (summary[r.status] !== undefined) summary[r.status] += 1;
    });
    summary.rate = rows.length ? Math.round((((summary.present + summary.late) / rows.length) * 100) * 10) / 10 : null;
    res.json({ records: rows, summary });
  })
);
