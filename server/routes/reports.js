import { Router } from 'express';
import { admin } from '../supabase.js';
import { h, httpError, validateDate } from '../util.js';
import { accessibleClassIds, classesMap, requireStudent, teacherClassIds } from '../access.js';
import { GRADES } from '../util.js';

export const reportsRouter = Router();

function pct(n, d) {
  if (!d) return null;
  return Math.round((n / d) * 1000) / 10;
}

async function overview() {
  const [{ data: classes }, { count: studentsCount }, { count: teachersCount }, { count: examsCount }, { count: assignmentCount }] =
    await Promise.all([
      admin.from('classes').select('*'),
      admin.from('students').select('id', { count: 'exact', head: true }).eq('status', 'active'),
      admin.from('profiles').select('id', { count: 'exact', head: true }).eq('role', 'teacher'),
      admin.from('exams').select('id', { count: 'exact', head: true }),
      admin.from('assignments').select('id', { count: 'exact', head: true }),
    ]);

  const cls = classes || [];
  const clsIds = cls.map((c) => c.id);

  const [{ data: allStudents }, { data: att }, { data: scores }, { data: examRows }] = await Promise.all([
    admin.from('students').select('id, class_id, status, grade').neq('status', 'transferred'),
    clsIds.length
      ? admin.from('attendance').select('student_id, status, date, class_id').in('class_id', clsIds)
      : Promise.resolve({ data: [] }),
    clsIds.length ? admin.from('exams').select('id, class_id, max_score').in('class_id', clsIds) : Promise.resolve({ data: [] }),
    admin.from('exams').select('id, class_id, max_score, title, subject, exam_date, created_at').order('created_at', { ascending: false }).limit(200),
  ]);

  const activeByClass = new Map();
  (allStudents || []).forEach((s) => {
    if (s.status === 'active') activeByClass.set(s.class_id, (activeByClass.get(s.class_id) || 0) + 1);
  });

  const { data: teachers } = await admin.from('profiles').select('id, full_name').eq('role', 'teacher');
  const tmap = new Map((teachers || []).map((t) => [t.id, t.full_name]));

  const attendanceSummary = { present: 0, absent: 0, late: 0, excused: 0 };
  (att || []).forEach((r) => {
    if (attendanceSummary[r.status] !== undefined) attendanceSummary[r.status] += 1;
  });
  const attTotal = (att || []).length;

  const examMap = new Map();
  (examRows || []).forEach((e) => examMap.set(e.id, e));
  const scoreByExam = new Map();
  const scoreByStudent = new Map();
  (scores || []).forEach((s) => {
    const exam = examMap.get(s.exam_id);
    if (!exam) return;
    const max = Number(exam.max_score) || 100;
    if (!scoreByStudent.has(s.student_id)) scoreByStudent.set(s.student_id, []);
    scoreByStudent.get(s.student_id).push({ score: Number(s.score), max, pct: (Number(s.score) / max) * 100, exam });
    const t = scoreByExam.get(s.exam_id) || { sum: 0, count: 0 };
    t.sum += (Number(s.score) / max) * 100;
    t.count += 1;
    scoreByExam.set(s.exam_id, t);
  });

  const classCards = cls
    .map((c) => {
      const t = scoreByExam.get(c.id);
      const mapped = new Map();
      cls.forEach((x) => mapped.set(x.id, x));
      return {
        id: c.id,
        grade: c.grade,
        section: c.section,
        room: c.room,
        homeroom_name: c.homeroom_teacher_id ? tmap.get(c.homeroom_teacher_id) || null : null,
        students_count: activeByClass.get(c.id) || 0,
      };
    })
    .sort((a, b) => GRADES.indexOf(a.grade) - GRADES.indexOf(b.grade) || String(a.section).localeCompare(String(b.section)));

  const gradeDistribution = GRADES.map((g) => ({
    grade: g,
    students: (allStudents || []).filter((s) => s.status === 'active' && s.grade === g).length,
    classes: cls.filter((c) => c.grade === g).length,
  }));

  const performance = cls.map((c) => {
    const studentIds = (allStudents || []).filter((s) => s.class_id === c.id && s.status === 'active').map((s) => s.id);
    const examIds = (examRows || []).filter((e) => e.class_id === c.id).map((e) => e.id);
    let sum = 0;
    let count = 0;
    (scores || []).forEach((s) => {
      if (!examIds.includes(s.exam_id) || !studentIds.includes(s.student_id)) return;
      const exam = examMap.get(s.exam_id);
      const max = Number(exam?.max_score) || 100;
      sum += (Number(s.score) / max) * 100;
      count += 1;
    });
    return {
      id: c.id,
      grade: c.grade,
      section: c.section,
      students_count: studentIds.length,
      average: count ? Math.round((sum / count) * 10) / 10 : null,
      scores_count: count,
    };
  });
  performance.sort((a, b) => GRADES.indexOf(a.grade) - GRADES.indexOf(b.grade) || String(a.section).localeCompare(String(b.section)));

  return {
    totals: {
      students: studentsCount || 0,
      teachers: teachersCount || 0,
      classes: cls.length,
      exams: examsCount || 0,
      assignments: assignmentCount || 0,
      attendance_rate: attTotal ? Math.round((((attendanceSummary.present + attendanceSummary.late) / attTotal) * 1000)) / 10 : null,
      attendance_records: attTotal,
    },
    attendance_summary: attendanceSummary,
    grade_distribution: gradeDistribution,
    classes: classCards,
    performance,
    latest_exams: (examRows || []).slice(0, 6).map((e) => {
      const c = cls.find((x) => x.id === e.class_id);
      const t = scoreByExam.get(e.id);
      return {
        id: e.id,
        title: e.title,
        subject: e.subject,
        class_label: c ? `${c.grade} - ${c.section}` : '',
        average: t?.count ? Math.round((t.sum / t.count) * 10) / 10 : null,
        count: t?.count || 0,
      };
    }),
  };
}

reportsRouter.get(
  '/overview',
  h(async (req, res) => {
    if (req.user.role !== 'admin') throw httpError(403, 'هذه التقارير متاحة للمدير فقط');
    res.json(await overview());
  })
);

reportsRouter.get(
  '/attendance',
  h(async (req, res) => {
    if (req.user.role === 'student') throw httpError(403, 'غير مصرح');
    let classIds;
    if (req.user.role === 'admin') {
      if (req.query.class_id) classIds = [String(req.query.class_id)];
      else {
        const { data: cls } = await admin.from('classes').select('id');
        classIds = (cls || []).map((c) => c.id);
      }
    } else {
      classIds = await accessibleClassIds(req.user);
      if (req.query.class_id) {
        if (!classIds.includes(String(req.query.class_id))) throw httpError(403, 'الفصل لا يتبع فصولك');
        classIds = [String(req.query.class_id)];
      }
    }
    const from = req.query.from ? validateDate(req.query.from, 'تاريخ البداية') : '2000-01-01';
    const to = req.query.to ? validateDate(req.query.to, 'تاريخ النهاية') : '2100-01-01';
    if (!classIds.length) return res.json({ classes: [], summary: { present: 0, absent: 0, late: 0, excused: 0, total: 0, rate: null } });

    const [{ data: att }, { data: students }] = await Promise.all([
      admin.from('attendance').select('student_id, class_id, status, date, note').in('class_id', classIds).gte('date', from).lte('date', to),
      admin.from('students').select('id, full_name, student_number, class_id').in('class_id', classIds).neq('status', 'transferred'),
    ]);
    const cmap = await classesMap();
    const smap = new Map((students || []).map((s) => [s.id, s]));
    const summary = { present: 0, absent: 0, late: 0, excused: 0, total: 0 };
    const perStudent = new Map();
    (att || []).forEach((r) => {
      summary.total += 1;
      if (summary[r.status] !== undefined) summary[r.status] += 1;
      const t = perStudent.get(r.student_id) || { student_id: r.student_id, present: 0, absent: 0, late: 0, excused: 0, total: 0 };
      t.total += 1;
      if (t[r.status] !== undefined) t[r.status] += 1;
      perStudent.set(r.student_id, t);
    });
    summary.rate = summary.total ? Math.round((((summary.present + summary.late) / summary.total) * 1000)) / 10 : null;

    const studentsReport = [...perStudent.values()]
      .map((t) => {
        const s = smap.get(t.student_id);
        const c = s ? cmap.get(s.class_id) : null;
        return {
          ...t,
          full_name: s?.full_name || '—',
          student_number: s?.student_number || '',
          class_label: c ? `${c.grade} - ${c.section}` : '',
          rate: t.total ? Math.round((((t.present + t.late) / t.total) * 1000)) / 10 : null,
        };
      })
      .sort((a, b) => (a.rate ?? 101) - (b.rate ?? 101));

    const classes = classIds
      .map((id) => cmap.get(id))
      .filter(Boolean)
      .map((c) => ({ id: c.id, label: `${c.grade} - شعبة ${c.section}` }));

    res.json({ classes, summary, students: studentsReport, from, to });
  })
);

// لوحة التحكم حسب الدور
reportsRouter.get(
  '/dashboard',
  h(async (req, res) => {
    if (req.user.role === 'admin') return res.json({ role: 'admin', ...(await overview()) });

    if (req.user.role === 'student') {
      const student = await requireStudent(req);
      return res.json({
        role: 'student',
        student: {
          full_name: student.full_name,
          student_number: student.student_number,
          grade: student.grade,
          class_id: student.class_id,
        },
      });
    }

    // معلم
    const classIds = await teacherClassIds(req.user.id);
    const cmap = await classesMap();
    const [{ data: students }, { data: assignments }, { data: examsRaw }] = await Promise.all([
      classIds.length
        ? admin.from('students').select('id, class_id').eq('status', 'active').in('class_id', classIds)
        : Promise.resolve({ data: [] }),
      classIds.length
        ? admin.from('assignments').select('id, class_id, title, subject, due_date').in('class_id', classIds).order('created_at', { ascending: false }).limit(5)
        : Promise.resolve({ data: [] }),
      classIds.length
        ? admin.from('exams').select('id, class_id, title, subject, exam_date, max_score').in('class_id', classIds)
        : Promise.resolve({ data: [] }),
    ]);
    const activeExams = examsRaw || [];
    const examIds = activeExams.map((e) => e.id);
    const { data: scores } = examIds.length
      ? await admin.from('scores').select('exam_id').in('exam_id', examIds)
      : { data: [] };
    const countedExams = new Set((scores || []).map((s) => s.exam_id));
    const classes = classIds
      .map((id) => cmap.get(id))
      .filter(Boolean)
      .map((c) => ({
        id: c.id,
        grade: c.grade,
        section: c.section,
        students_count: (students || []).filter((s) => s.class_id === c.id).length,
        is_homeroom: c.homeroom_teacher_id === req.user.id,
      }))
      .sort((a, b) => GRADES.indexOf(a.grade) - GRADES.indexOf(b.grade));

    res.json({
      role: 'teacher',
      classes,
      totals: {
        classes: classes.length,
        students: (students || []).length,
        exams: activeExams.length,
        exams_pending_scores: activeExams.filter((e) => !countedExams.has(e.id)).length,
      },
      assignments: (assignments || []).map((a) => {
        const c = cmap.get(a.class_id);
        return { ...a, class_label: c ? `${c.grade} - ${c.section}` : '' };
      }),
    });
  })
);
