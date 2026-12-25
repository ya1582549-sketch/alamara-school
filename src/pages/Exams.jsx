import React, { useCallback, useEffect, useMemo, useState } from 'react';
import { api, useRealtime } from '../api.js';
import { useAuth } from '../auth.jsx';
import { Loading, Empty, ErrorBox, Modal, Field, Confirm, useToast, PageHeader, Badge } from '../components/ui.jsx';
import { GRADES, GRADE_NAMES, EXAM_TYPES, classLabel, gradeName, fmtDate, todayISO, shortNumber } from '../utils.js';

const TYPE_KEYS = Object.keys(EXAM_TYPES);
const EMPTY_EXAM = {
  title: '',
  subject: '',
  class_id: '',
  type: TYPE_KEYS.includes('monthly') ? 'monthly' : TYPE_KEYS[0] || 'other',
  max_score: 100,
  exam_date: todayISO(),
  term: '',
  published: false,
};

function scoreTone(pct) {
  if (pct === null || pct === undefined) return 'score-pill';
  if (pct >= 80) return 'score-pill score-good';
  if (pct >= 50) return 'score-pill score-mid';
  return 'score-pill score-low';
}

export default function Exams() {
  const { user } = useAuth();
  const toast = useToast();

  const [rows, setRows] = useState([]);
  const [classes, setClasses] = useState([]);
  const [loading, setLoading] = useState(true);
  const [error, setError] = useState(null);
  const [classId, setClassId] = useState('');
  const [q, setQ] = useState('');

  const [modal, setModal] = useState(null);
  const [formError, setFormError] = useState('');
  const [busy, setBusy] = useState(false);
  const [confirmDel, setConfirmDel] = useState(null);
  const [scores, setScores] = useState(null); // { exam, students:[{student_id,full_name,student_number,score}], values:{}, loading }
  const [scoresError, setScoresError] = useState('');

  const load = useCallback(async () => {
    try {
      const [list, cls] = await Promise.all([api.get('/exams'), api.get('/classes')]);
      setRows(Array.isArray(list) ? list : []);
      setClasses(Array.isArray(cls) ? cls : []);
      setError(null);
    } catch (e) {
      setError(e.message || 'تعذر تحميل الاختبارات');
    } finally {
      setLoading(false);
    }
  }, []);

  useEffect(() => {
    load();
  }, [load]);

  useRealtime(['exams', 'scores', 'classes'], load);

  const filtered = useMemo(() => {
    const term = q.trim().toLowerCase();
    return rows.filter((e) => {
      if (classId && e.class_id !== classId) return false;
      if (!term) return true;
      return [e.title, e.subject].some((v) => String(v || '').toLowerCase().includes(term));
    });
  }, [rows, classId, q]);

  const openCreate = () => {
    setFormError('');
    setModal({ mode: 'create', data: { ...EMPTY_EXAM, class_id: classId || '' } });
  };

  const openEdit = (e) => {
    setFormError('');
    setModal({
      mode: 'edit',
      id: e.id,
      data: {
        title: e.title || '',
        subject: e.subject || '',
        class_id: e.class_id || '',
        type: e.type || EMPTY_EXAM.type,
        max_score: Number(e.max_score) || 100,
        exam_date: e.exam_date ? String(e.exam_date).slice(0, 10) : '',
        term: e.term || '',
        published: Boolean(e.published),
      },
    });
  };

  const setF = (key, value) => setModal((m) => ({ ...m, data: { ...m.data, [key]: value } }));

  const saveExam = async () => {
    const d = modal.data;
    setFormError('');
    if (!d.title.trim()) return setFormError('عنوان الاختبار مطلوب');
    if (!d.subject.trim()) return setFormError('المادة مطلوبة');
    if (!d.class_id) return setFormError('اختر الفصل');
    const max = Number(d.max_score);
    if (!Number.isFinite(max) || max <= 0 || max > 1000) return setFormError('الدرجة العظمى يجب أن تكون بين 1 و 1000');
    if (d.exam_date && !/^\d{4}-\d{2}-\d{2}$/.test(d.exam_date)) return setFormError('تاريخ الاختبار غير صحيح');
    setBusy(true);
    try {
      const payload = {
        title: d.title.trim(),
        subject: d.subject.trim(),
        class_id: d.class_id,
        type: d.type,
        max_score: max,
        exam_date: d.exam_date || null,
        term: d.term.trim(),
        published: Boolean(d.published),
      };
      if (modal.mode === 'create') {
        await api.post('/exams', payload);
        toast.success('تم إنشاء الاختبار');
      } else {
        await api.patch(`/exams/${modal.id}`, payload);
        toast.success('تم تحديث الاختبار');
      }
      setModal(null);
      load();
    } catch (e) {
      setFormError(e.message || 'تعذر حفظ الاختبار');
    } finally {
      setBusy(false);
    }
  };

  const togglePublish = async (e) => {
    setBusy(true);
    try {
      await api.patch(`/exams/${e.id}`, { published: !e.published });
      toast.success(!e.published ? 'تم نشر الاختبار وأصبحت النتائج مرئية للطلاب' : 'تم إخفاء الاختبار عن الطلاب');
      load();
    } catch (err) {
      toast.error(err.message || 'تعذر تغيير حالة النشر');
    } finally {
      setBusy(false);
    }
  };

  const doDelete = async () => {
    setBusy(true);
    try {
      await api.del(`/exams/${confirmDel.id}`);
      toast.success('تم حذف الاختبار ودرجاته');
      setConfirmDel(null);
      load();
    } catch (e) {
      toast.error(e.message || 'تعذر حذف الاختبار');
    } finally {
      setBusy(false);
    }
  };

  const openScores = async (e) => {
    setScoresError('');
    setScores({ exam: e, students: [], values: {}, loading: true });
    try {
      const d = await api.get(`/exams/${e.id}/scores`);
      const values = {};
      (d.students || []).forEach((s) => {
        values[s.student_id] = s.score === null || s.score === undefined ? '' : String(s.score);
      });
      setScores({ exam: d.exam || e, students: d.students || [], values, loading: false });
    } catch (err) {
      toast.error(err.message || 'تعذر جلب قائمة الدرجات');
      setScores(null);
    }
  };

  const saveScores = async () => {
    const ex = scores.exam;
    const max = Number(ex.max_score);
    const list = [];
    for (const s of scores.students) {
      const raw = scores.values[s.student_id];
      const v = raw === undefined ? '' : String(raw).trim();
      if (v === '') {
        list.push({ student_id: s.student_id, score: null });
        continue;
      }
      const n = Number(v);
      if (!Number.isFinite(n) || n < 0 || n > max) {
        setScoresError(`الدرجة التي أدخلتها للطالب ${s.full_name} يجب أن تكون بين 0 و ${max}`);
        return;
      }
      list.push({ student_id: s.student_id, score: n });
    }
    setBusy(true);
    setScoresError('');
    try {
      const res = await api.post(`/exams/${ex.id}/scores`, { scores: list });
      toast.success(`تم حفظ الدرجات (${res.saved ?? list.filter((x) => x.score !== null).length})`);
      setScores(null);
      load();
    } catch (err) {
      setScoresError(err.message || 'تعذر حفظ الدرجات');
    } finally {
      setBusy(false);
    }
  };

  if (loading) return <Loading />;
  if (error) return <ErrorBox error={error} onRetry={load} />;

  const filled = scores
    ? scores.students.filter((s) => String(scores.values[s.student_id] ?? '').trim() !== '').length
    : 0;

  return (
    <>
      <PageHeader
        title="الاختبارات وتسجيل الدرجات"
        subtitle="إنشاء الاختبارات للفصول والمواد، رصد الدرجات، ونشر النتائج للطلاب."
        actions={
          <button type="button" className="btn btn-primary" disabled={classes.length === 0} onClick={openCreate}>
            + اختبار جديد
          </button>
        }
      />

      {classes.length === 0 ? (
        <div className="alert alert-warn">لا توجد فصول متاحة لك. أنشئ فصلاً دراسياً أولاً (من صفحة الفصول) حتى تتمكن من إنشاء اختبار.</div>
      ) : null}

      <div className="card">
        <div className="card-head">
          <div className="filters">
            <div className="search-field">
              <input value={q} onChange={(e) => setQ(e.target.value)} placeholder="بحث بعنوان الاختبار أو المادة..." aria-label="بحث" />
            </div>
            <select value={classId} onChange={(e) => setClassId(e.target.value)} aria-label="الفصل">
              <option value="">كل الفصول</option>
              {classes.map((c) => (
                <option key={c.id} value={c.id}>{classLabel(c)}</option>
              ))}
            </select>
          </div>
          <span className="badge badge-neutral">العدد: {filtered.length}</span>
        </div>
        <div className="card-body flush">
          {filtered.length === 0 ? (
            <Empty title="لا توجد اختبارات" text="أنشئ اختباراً جديداً لتسجيل درجات الطلاب فيه." />
          ) : (
            <div className="table-wrap">
              <table className="table">
                <thead>
                  <tr>
                    <th>عنوان الاختبار</th>
                    <th>المادة</th>
                    <th>النوع</th>
                    <th>الصف / الفصل</th>
                    <th>التاريخ</th>
                    <th>الدرجة العظمى</th>
                    <th>عدد الدرجات</th>
                    <th>النشر</th>
                    <th>إجراءات</th>
                  </tr>
                </thead>
                <tbody>
                  {filtered.map((e) => (
                    <tr key={e.id}>
                      <td>
                        <div className="cell-main">{e.title}</div>
                        {e.term ? <div className="cell-sub">{e.term}</div> : null}
                      </td>
                      <td>{e.subject}</td>
                      <td>{EXAM_TYPES[e.type] || e.type}</td>
                      <td>{e.class ? classLabel(e.class) : gradeName(e.grade)}</td>
                      <td>{e.exam_date ? fmtDate(e.exam_date) : '—'}</td>
                      <td>{shortNumber(e.max_score)}</td>
                      <td>
                        {e.scores_count ?? 0}
                        {e.average !== undefined && e.average !== null ? (
                          <div className="cell-sub">المتوسط: {shortNumber(e.average)}</div>
                        ) : null}
                      </td>
                      <td>
                        <Badge tone={e.published ? 'green' : 'neutral'}>{e.published ? 'منشور' : 'غير منشور'}</Badge>
                      </td>
                      <td className="actions-cell">
                        <button type="button" className="btn btn-sm btn-primary" onClick={() => openScores(e)}>رصد الدرجات</button>
                        <button type="button" className="btn btn-sm btn-ghost" onClick={() => openEdit(e)}>تعديل</button>
                        <button type="button" className="btn btn-sm btn-ghost" disabled={busy} onClick={() => togglePublish(e)}>
                          {e.published ? 'إخفاء' : 'نشر'}
                        </button>
                        <button type="button" className="btn btn-sm btn-danger" disabled={busy} onClick={() => setConfirmDel(e)}>حذف</button>
                      </td>
                    </tr>
                  ))}
                </tbody>
              </table>
            </div>
          )}
        </div>
      </div>

      {modal && (
        <Modal
          open
          title={modal.mode === 'create' ? 'اختبار جديد' : 'تعديل الاختبار'}
          onClose={() => !busy && setModal(null)}
          footer={
            <>
              <button type="button" className="btn btn-ghost" disabled={busy} onClick={() => setModal(null)}>إلغاء</button>
              <button type="button" className="btn btn-primary" disabled={busy} onClick={saveExam}>
                {busy ? 'جارٍ الحفظ...' : 'حفظ'}
              </button>
            </>
          }
        >
          {formError && <div className="alert alert-danger">{formError}</div>}
          <div className="form-grid">
            <Field label="عنوان الاختبار" required>
              <input value={modal.data.title} onChange={(e) => setF('title', e.target.value)} placeholder="مثال: اختبار نهاية الفصل" />
            </Field>
            <Field label="المادة" required>
              <input value={modal.data.subject} onChange={(e) => setF('subject', e.target.value)} placeholder="مثال: الرياضيات" />
            </Field>
            <Field label="الفصل" required>
              <select value={modal.data.class_id} onChange={(e) => setF('class_id', e.target.value)}>
                <option value="">اختر الفصل</option>
                {classes.map((c) => (
                  <option key={c.id} value={c.id}>{classLabel(c)}</option>
                ))}
              </select>
            </Field>
            <Field label="نوع الاختبار">
              <select value={modal.data.type} onChange={(e) => setF('type', e.target.value)}>
                {Object.entries(EXAM_TYPES).map(([k, v]) => (
                  <option key={k} value={k}>{v}</option>
                ))}
              </select>
            </Field>
            <Field label="الدرجة العظمى" required>
              <input type="number" min="1" max="1000" value={modal.data.max_score} onChange={(e) => setF('max_score', e.target.value)} />
            </Field>
            <Field label="تاريخ الاختبار">
              <input type="date" value={modal.data.exam_date} onChange={(e) => setF('exam_date', e.target.value)} />
            </Field>
            <Field label="الفصل الدراسي / الدورة">
              <input value={modal.data.term} onChange={(e) => setF('term', e.target.value)} placeholder="مثال: الفصل الأول" />
            </Field>
            <Field label="النشر للطلاب" className="full">
              <label className="checkbox-row">
                <input type="checkbox" checked={modal.data.published} onChange={(e) => setF('published', e.target.checked)} />
                <span>نشر النتائج للطلاب بعد رصد الدرجات</span>
              </label>
            </Field>
          </div>
        </Modal>
      )}

      {scores && (
        <Modal
          open
          size="lg"
          title={`رصد الدرجات: ${scores.exam.title}`}
          onClose={() => !busy && setScores(null)}
          footer={
            <>
              <span className="muted small">تم إدخال {filled} من {scores.students.length} درجة</span>
              <button type="button" className="btn btn-ghost" disabled={busy} onClick={() => setScores(null)}>إلغاء</button>
              <button type="button" className="btn btn-primary" disabled={busy || scores.loading || scores.students.length === 0} onClick={saveScores}>
                {busy ? 'جارٍ الحفظ...' : 'حفظ الدرجات'}
              </button>
            </>
          }
        >
          <div className="alert alert-info">
            {scores.exam.subject} — {scores.exam.class ? classLabel(scores.exam.class) : ''} — الدرجة العظمى: {shortNumber(scores.exam.max_score)}
          </div>
          {scoresError && <div className="alert alert-danger">{scoresError}</div>}
          {scores.loading ? (
            <Loading label="جارٍ تحميل قائمة الطلاب..." />
          ) : scores.students.length === 0 ? (
            <Empty title="لا يوجد طلاب في هذا الفصل" text="أضف الطلاب إلى الفصل أولاً من صفحة الطلاب." />
          ) : (
            <div className="table-wrap">
              <table className="table">
                <thead>
                  <tr>
                    <th>الطالب</th>
                    <th>رقم الطالب</th>
                    <th>الدرجة</th>
                    <th>النسبة</th>
                  </tr>
                </thead>
                <tbody>
                  {scores.students.map((s) => {
                    const raw = String(scores.values[s.student_id] ?? '').trim();
                    const num = raw === '' ? null : Number(raw);
                    const max = Number(scores.exam.max_score) || 100;
                    const pct = num === null || !Number.isFinite(num) ? null : Math.round((num / max) * 1000) / 10;
                    return (
                      <tr key={s.student_id}>
                        <td>{s.full_name}</td>
                        <td dir="ltr">{s.student_number}</td>
                        <td>
                          <input
                            className="num-input"
                            type="number"
                            min="0"
                            max={max}
                            step="0.5"
                            dir="ltr"
                            value={scores.values[s.student_id] ?? ''}
                            onChange={(e) =>
                              setScores((sc) => ({ ...sc, values: { ...sc.values, [s.student_id]: e.target.value } }))
                            }
                            aria-label={`درجة ${s.full_name}`}
                          />
                        </td>
                        <td><span className={scoreTone(pct)}>{pct === null ? '—' : `${pct}%`}</span></td>
                      </tr>
                    );
                  })}
                </tbody>
              </table>
            </div>
          )}
        </Modal>
      )}

      <Confirm
        open={!!confirmDel}
        title="حذف الاختبار"
        message={confirmDel ? `سيتم حذف اختبار «${confirmDel.title}» وجميع الدرجات المسجلة فيه نهائياً. هل أنت متأكد؟` : ''}
        confirmText="حذف نهائي"
        tone="danger"
        busy={busy}
        onCancel={() => !busy && setConfirmDel(null)}
        onConfirm={doDelete}
      />
    </>
  );
}
