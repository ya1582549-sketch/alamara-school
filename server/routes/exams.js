import { Router } from 'express';
import { admin } from '../supabase.js';
import {
  h,
  httpError,
  requireFields,
  clean,
  validateDate,
  logActivity,
  broadcast,
  EXAM_TYPES,
} from '../util.js';
import { accessibleClassIds, assertClassAccess, classesMap, requireStudent, teacherClassIds } from '../access.js';

export const examsRouter = Router();
export const resultsRouter = Router();

async function decorateExams(exams) {
  if (!exams.length) return [];
  const ids = exams.map((e) => e.id);
  const tids = [...new Set(exams.map((e) => e.teacher_id).filter(Boolean))];
  const [{ data: scores }, { data: teachers }, cmap] = await Promise.all([
    admin.from('scores').select('exam_id, score').in('exam_id', ids),
    tids.length ? admin.from('profiles').select('id, full_name').in('id', tids) : Promise.resolve({ data: [] }),
    classesMap(),
  ]);
  const tally = new Map();
  (scores || []).forEach((s) => {
    if (s.score === null || s.score === undefined) return;
    const t = tally.get(s.exam_id) || { count: 0, sum: 0 };
    t.count += 1;
    t.sum += Number(s.score);
    tally.set(s.exam_id, t);
  });
  const tmap = new Map((teachers || []).map((t) => [t.id, t.full_name]));
  return exams.map((e) => {
    const t = tally.get(e.id) || { count: 0, sum: 0 };
    const c = cmap.get(e.class_id);
    return {
      ...e,
      class: c ? { id: c.id, grade: c.grade, section: c.section } : null,
      teacher_name: tmap.get(e.teacher_id) || null,
      scores_count: t.count,
      average: t.count ? Math.round((t.sum / t.count) * 10) / 10 : null,
    };
  });
}

async function getExamWithAccess(req, { write = false } = {}) {
  const { data: exam } = await admin.from('exams').select('*').eq('id', req.params.id).maybeSingle();
  if (!exam) throw httpError(404, 'الاختبار غير موجود');
  await assertClassAccess(req.user, exam.class_id);
  if (write && req.user.role === 'teacher' && exam.teacher_id !== req.user.id) {
    throw httpError(403, 'يمكنك تعديل الاختبارات التي أنشأتها فقط');
  }
  return exam;
}

examsRouter.get(
  '/',
  h(async (req, res) => {
    const ids = await accessibleClassIds(req.user);
    if (!ids.length) return res.json([]);
    let q = admin
      .from('exams')
      .select('*')
      .in('class_id', ids)
      .order('created_at', { ascending: false });
    if (req.query.class_id) q = q.eq('class_id', String(req.query.class_id));
    const { data, error } = await q;
    if (error) throw httpError(500, 'تعذر جلب الاختبارات');
    const rows = await decorateExams(data || []);
    rows.sort((a, b) => String(b.exam_date || b.created_at).localeCompare(String(a.exam_date || a.created_at)));
    res.json(rows);
  })
);

examsRouter.post(
  '/',
  h(async (req, res) => {
    const b = req.body || {};
    requireFields(b, ['title', 'subject', 'class_id'], {
      title: 'عنوان الاختبار',
      subject: 'المادة',
      class_id: 'الفصل',
    });
    const type = b.type && EXAM_TYPES.includes(b.type) ? b.type : 'exam';
    const maxScore = Number(b.max_score ?? 100);
    if (!Number.isFinite(maxScore) || maxScore <= 0 || maxScore > 1000) throw httpError(400, 'الدرجة العظمى غير صحيحة');
    await assertClassAccess(req.user, b.class_id);

    const { data: row, error } = await admin
      .from('exams')
      .insert({
        title: String(b.title).trim().slice(0, 150),
        type,
        subject: String(b.subject).trim().slice(0, 80),
        class_id: b.class_id,
        teacher_id: req.user.id,
        max_score: maxScore,
        exam_date: b.exam_date ? validateDate(b.exam_date, 'تاريخ الاختبار') : null,
        term: clean(b.term, 60),
        published: b.published !== false,
      })
      .select()
      .single();
    if (error) throw httpError(500, 'تعذر إنشاء الاختبار');
    await logActivity(req.user, 'exam.created', 'exam', row.id, `إنشاء ${type === 'exam' ? 'اختبار' : 'تقييم'} "${row.title}" - ${row.subject}`);
    broadcast('exams', { class_id: row.class_id });
    const [decorated] = await decorateExams([row]);
    res.status(201).json(decorated);
  })
);

examsRouter.patch(
  '/:id',
  h(async (req, res) => {
    const exam = await getExamWithAccess(req, { write: true });
    const b = req.body || {};
    const patch = {};
    if (b.title !== undefined) {
      const t = String(b.title).trim().slice(0, 150);
      if (!t) throw httpError(400, 'عنوان الاختبار مطلوب');
      patch.title = t;
    }
    if (b.subject !== undefined) patch.subject = String(b.subject).trim().slice(0, 80);
    if (b.type !== undefined && EXAM_TYPES.includes(b.type)) patch.type = b.type;
    if (b.max_score !== undefined) {
      const m = Number(b.max_score);
      if (!Number.isFinite(m) || m <= 0 || m > 1000) throw httpError(400, 'الدرجة العظمى غير صحيحة');
      patch.max_score = m;
    }
    if ('exam_date' in b) patch.exam_date = b.exam_date ? validateDate(b.exam_date, 'تاريخ الاختبار') : null;
    if ('term' in b) patch.term = clean(b.term, 60);
    if (b.published !== undefined) patch.published = Boolean(b.published);
    if ('class_id' in b && b.class_id !== exam.class_id) {
      await assertClassAccess(req.user, b.class_id);
      patch.class_id = b.class_id;
    }
    const { data: row, error } = await admin.from('exams').update(patch).eq('id', exam.id).select().single();
    if (error) throw httpError(500, 'تعذر تحديث الاختبار');
    await logActivity(req.user, 'exam.updated', 'exam', exam.id, `تعديل الاختبار "${row.title}"`);
    broadcast('exams', { class_id: row.class_id });
    const [decorated] = await decorateExams([row]);
    res.json(decorated);
  })
);

examsRouter.delete(
  '/:id',
  h(async (req, res) => {
    const exam = await getExamWithAccess(req, { write: true });
    const { error } = await admin.from('exams').delete().eq('id', exam.id);
    if (error) throw httpError(500, 'تعذر حذف الاختبار');
    await logActivity(req.user, 'exam.deleted', 'exam', exam.id, `حذف الاختبار "${exam.title}" (${exam.subject})`);
    broadcast('exams', { class_id: exam.class_id });
    res.json({ success: true });
  })
);

// قائمة الطلاب مع درجاتهم في اختبار معين
examsRouter.get(
  '/:id/scores',
  h(async (req, res) => {
    const exam = await getExamWithAccess(req);
    const [{ data: students }, { data: scores }] = await Promise.all([
      admin.from('students').select('id, full_name, student_number').eq('class_id', exam.class_id).order('full_name'),
      admin.from('scores').select('student_id, score').eq('exam_id', exam.id),
    ]);
    const smap = new Map((scores || []).filter((s) => s.score !== null).map((s) => [s.student_id, Number(s.score)]));
    const [decorated] = await decorateExams([exam]);
    res.json({
      exam: decorated,
      students: (students || []).map((s) => ({
        student_id: s.id,
        full_name: s.full_name,
        student_number: s.student_number,
        score: smap.has(s.id) ? smap.get(s.id) : null,
      })),
    });
  })
);

examsRouter.post(
  '/:id/scores',
  h(async (req, res) => {
    const exam = await getExamWithAccess(req);
    const input = Array.isArray(req.body?.scores) ? req.body.scores : null;
    if (!input) throw httpError(400, 'قائمة الدرجات مطلوبة');
    const { data: students } = await admin.from('students').select('id').eq('class_id', exam.class_id);
    const validIds = new Set((students || []).map((s) => s.id));

    const upserts = [];
    const toDelete = [];
    for (const item of input) {
      if (!item || !validIds.has(item.student_id)) continue;
      if (item.score === null || item.score === '' || item.score === undefined) {
        toDelete.push(item.student_id);
        continue;
      }
      const n = Number(item.score);
      if (!Number.isFinite(n) || n < 0 || n > Number(exam.max_score)) {
        throw httpError(400, `الدرجة يجب أن تكون بين 0 و ${exam.max_score}`);
      }
      upserts.push({
        exam_id: exam.id,
        student_id: item.student_id,
        score: n,
        recorded_by: req.user.id,
        updated_at: new Date().toISOString(),
      });
    }
    if (upserts.length) {
      const { error } = await admin.from('scores').upsert(upserts, { onConflict: 'exam_id,student_id' });
      if (error) throw httpError(500, 'تعذر حفظ الدرجات');
    }
    if (toDelete.length) {
      await admin.from('scores').delete().eq('exam_id', exam.id).in('student_id', toDelete);
    }
    await logActivity(
      req.user,
      'scores.saved',
      'exam',
      exam.id,
      `تسجيل درجات "${exam.title}" (${exam.subject}) لعدد ${upserts.length} طالب`,
      { exam_id: exam.id, count: upserts.length, cleared: toDelete.length }
    );
    broadcast('scores', { class_id: exam.class_id });
    res.json({ success: true, saved: upserts.length });
  })
);

// نتائج الطالب نفسه فقط
export async function studentResults(student) {
  const { data: allScores } = await admin.from('scores').select('exam_id, score').eq('student_id', student.id);
  const scoredIds = (allScores || []).map((s) => s.exam_id);

  const [{ data: classExams }, { data: scoredExams }, cmap] = await Promise.all([
    student.class_id
      ? admin.from('exams').select('*').eq('class_id', student.class_id).eq('published', true)
      : Promise.resolve({ data: [] }),
    scoredIds.length
      ? admin.from('exams').select('*').in('id', scoredIds).eq('published', true)
      : Promise.resolve({ data: [] }),
    classesMap(),
  ]);

  const examMap = new Map();
  [...(classExams || []), ...(scoredExams || [])].forEach((e) => examMap.set(e.id, e));
  const smap = new Map((allScores || []).filter((s) => s.score !== null).map((s) => [s.exam_id, Number(s.score)]));

  const rows = [...examMap.values()].map((e) => {
    const score = smap.has(e.id) ? smap.get(e.id) : null;
    const c = cmap.get(e.class_id);
    return {
      ...e,
      class: c ? { id: c.id, grade: c.grade, section: c.section } : null,
      score,
      percentage: score !== null ? Math.round((score / Number(e.max_score)) * 1000) / 10 : null,
    };
  });
  rows.sort((a, b) => {
    const da = a.exam_date || a.created_at || '';
    const db = b.exam_date || b.created_at || '';
    return String(db).localeCompare(String(da));
  });

  const entered = rows.filter((r) => r.score !== null);
  const average = entered.length
    ? Math.round((entered.reduce((a, r) => a + r.percentage, 0) / entered.length) * 10) / 10
    : null;

  return {
    exams: rows,
    summary: {
      total: rows.length,
      entered: entered.length,
      pending: rows.length - entered.length,
      average,
    },
  };
}

resultsRouter.get(
  '/me',
  h(async (req, res) => {
    const student = await requireStudent(req);
    res.json(await studentResults(student));
  })
);
