import React, { useCallback, useEffect, useMemo, useState } from 'react';
import { api, useRealtime } from '../api.js';
import { useAuth } from '../auth.jsx';
import { Loading, Empty, ErrorBox, Modal, Field, Confirm, useToast, PageHeader, Badge } from '../components/ui.jsx';
import { classLabel, fmtDate, fmtDateTime, todayISO } from '../utils.js';

const EMPTY = { title: '', subject: '', class_id: '', due_date: '', description: '' };

export default function Assignments() {
  const { user } = useAuth();
  const isStudent = user.role === 'student';
  const isAdmin = user.role === 'admin';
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
  const [subs, setSubs] = useState(null); // {assignment, students, loading}
  const [submitting, setSubmitting] = useState(null);

  const load = useCallback(async () => {
    try {
      const reqs = [api.get('/assignments')];
      if (!isStudent) reqs.push(api.get('/classes'));
      const [list, cls] = await Promise.all(reqs);
      setRows(Array.isArray(list) ? list : []);
      setClasses(Array.isArray(cls) ? cls : []);
      setError(null);
    } catch (e) {
      setError(e.message || 'تعذر تحميل الواجبات');
    } finally {
      setLoading(false);
    }
  }, [isStudent]);

  useEffect(() => {
    load();
  }, [load]);

  useRealtime(['assignments', 'classes'], load);

  const filtered = useMemo(() => {
    const term = q.trim().toLowerCase();
    return rows.filter((a) => {
      if (!isStudent && classId && a.class_id !== classId) return false;
      if (!term) return true;
      return [a.title, a.subject, a.description].some((v) => String(v || '').toLowerCase().includes(term));
    });
  }, [rows, classId, q, isStudent]);

  const canManage = (a) => isAdmin || (user.role === 'teacher' && a.teacher_id === user.id);

  const openCreate = () => {
    setFormError('');
    setModal({ mode: 'create', data: { ...EMPTY, class_id: classId || '' } });
  };

  const openEdit = (a) => {
    setFormError('');
    setModal({
      mode: 'edit',
      id: a.id,
      data: {
        title: a.title || '',
        subject: a.subject || '',
        class_id: a.class_id || '',
        due_date: a.due_date ? String(a.due_date).slice(0, 10) : '',
        description: a.description || '',
      },
    });
  };

  const setF = (k, v) => setModal((m) => ({ ...m, data: { ...m.data, [k]: v } }));

  const save = async () => {
    const d = modal.data;
    setFormError('');
    if (!d.title.trim()) return setFormError('عنوان الواجب مطلوب');
    if (!d.subject.trim()) return setFormError('المادة مطلوبة');
    if (!d.class_id) return setFormError('اختر الفصل');
    if (d.due_date && !/^\d{4}-\d{2}-\d{2}$/.test(d.due_date)) return setFormError('تاريخ التسليم غير صحيح');
    setBusy(true);
    try {
      const payload = {
        title: d.title.trim(),
        subject: d.subject.trim(),
        class_id: d.class_id,
        description: d.description.trim(),
        due_date: d.due_date || null,
      };
      if (modal.mode === 'create') {
        await api.post('/assignments', payload);
        toast.success('تم إنشاء الواجب');
      } else {
        await api.patch(`/assignments/${modal.id}`, payload);
        toast.success('تم تحديث الواجب');
      }
      setModal(null);
      load();
    } catch (e) {
      setFormError(e.message || 'تعذر حفظ الواجب');
    } finally {
      setBusy(false);
    }
  };

  const doDelete = async () => {
    setBusy(true);
    try {
      await api.del(`/assignments/${confirmDel.id}`);
      toast.success('تم حذف الواجب');
      setConfirmDel(null);
      load();
    } catch (e) {
      toast.error(e.message || 'تعذر حذف الواجب');
    } finally {
      setBusy(false);
    }
  };

  const submitAssignment = async (a) => {
    setSubmitting(a.id);
    try {
      await api.post(`/assignments/${a.id}/submit`, {});
      toast.success('تم تسجيل تسليم الواجب');
      load();
    } catch (e) {
      toast.error(e.message || 'تعذر تسجيل التسليم');
    } finally {
      setSubmitting(null);
    }
  };

  const openSubs = async (a) => {
    setSubs({ assignment: a, students: [], loading: true });
    try {
      const d = await api.get(`/assignments/${a.id}/submissions`);
      setSubs({ assignment: d.assignment || a, students: d.students || [], loading: false });
    } catch (e) {
      toast.error(e.message || 'تعذر جلب حالة التسليم');
      setSubs(null);
    }
  };

  if (loading) return <Loading />;
  if (error) return <ErrorBox error={error} onRetry={load} />;

  return (
    <>
      <PageHeader
        title="الواجبات"
        subtitle={
          isStudent
            ? 'واجبات فصلِك المطلوبة، مع إمكانية تأكيد التسليم.'
            : 'إنشاء الواجبات للفصول، ومتابعة تسليم الطلاب.'
        }
        actions={
          !isStudent && classes.length > 0 ? (
            <button type="button" className="btn btn-primary" onClick={openCreate}>+ واجب جديد</button>
          ) : null
        }
      />

      {!isStudent && classes.length === 0 ? (
        <div className="alert alert-warn">لا توجد فصول متاحة لك. أنشئ فصلاً دراسياً أولاً حتى تتمكن من إضافة واجب.</div>
      ) : null}

      <div className="card">
        <div className="card-head">
          <div className="filters">
            <div className="search-field">
              <input value={q} onChange={(e) => setQ(e.target.value)} placeholder="بحث بعنوان الواجب أو المادة..." aria-label="بحث" />
            </div>
            {!isStudent && (
              <select value={classId} onChange={(e) => setClassId(e.target.value)} aria-label="الفصل">
                <option value="">كل الفصول</option>
                {classes.map((c) => (
                  <option key={c.id} value={c.id}>{classLabel(c)}</option>
                ))}
              </select>
            )}
          </div>
          <span className="badge badge-neutral">العدد: {filtered.length}</span>
        </div>
        <div className="card-body flush">
          {filtered.length === 0 ? (
            <Empty
              title="لا توجد واجبات"
              text={isStudent ? 'لم يُنشر أي واجب لفصلك حتى الآن.' : 'أضف واجباً جديداً من الزر أعلاه.'}
            />
          ) : (
            <div className="table-wrap">
              <table className="table">
                <thead>
                  <tr>
                    <th>الواجب</th>
                    <th>المادة</th>
                    <th>الفصل</th>
                    {!isStudent && <th>المعلم</th>}
                    <th>موعد التسليم</th>
                    {isStudent ? <th>حالة التسليم</th> : <th>عدد المُسلّمين</th>}
                    <th>إجراءات</th>
                  </tr>
                </thead>
                <tbody>
                  {filtered.map((a) => {
                    const overdue = a.due_date && !a.submission && String(a.due_date).slice(0, 10) < todayISO();
                    const delivered = isStudent && a.submission && a.submission.status === 'submitted';
                    return (
                      <tr key={a.id}>
                        <td>
                          <div className="cell-main">{a.title}</div>
                          {a.description ? <div className="cell-sub">{a.description}</div> : null}
                        </td>
                        <td>{a.subject}</td>
                        <td>{a.class ? classLabel(a.class) : '—'}</td>
                        {!isStudent && <td>{a.teacher_name || '—'}</td>}
                        <td>
                          {a.due_date ? (
                            <Badge tone={overdue ? 'red' : 'blue'}>{fmtDate(a.due_date)}</Badge>
                          ) : '—'}
                        </td>
                        {isStudent ? (
                          <td>
                            {delivered ? (
                              <Badge tone="green">تم التسليم</Badge>
                            ) : (
                              <Badge tone={overdue ? 'red' : 'amber'}>{overdue ? 'متأخر' : 'لم يُسلَّم'}</Badge>
                            )}
                            {delivered && a.submission.delivered_at ? (
                              <div className="cell-sub">{fmtDateTime(a.submission.delivered_at)}</div>
                            ) : null}
                          </td>
                        ) : (
                          <td>{a.submissions_count ?? 0}</td>
                        )}
                        <td className="actions-cell">
                          {isStudent ? (
                            delivered ? (
                              <span className="muted small">—</span>
                            ) : (
                              <button type="button" className="btn btn-sm btn-primary" disabled={submitting === a.id} onClick={() => submitAssignment(a)}>
                                {submitting === a.id ? 'جارٍ التسليم...' : 'تسليم الواجب'}
                              </button>
                            )
                          ) : (
                            <>
                              <button type="button" className="btn btn-sm btn-ghost" onClick={() => openSubs(a)}>التسليمات</button>
                              {canManage(a) && (
                                <>
                                  <button type="button" className="btn btn-sm btn-ghost" onClick={() => openEdit(a)}>تعديل</button>
                                  <button type="button" className="btn btn-sm btn-danger" disabled={busy} onClick={() => setConfirmDel(a)}>حذف</button>
                                </>
                              )}
                            </>
                          )}
                        </td>
                      </tr>
                    );
                  })}
                </tbody>
              </table>
            </div>
          )}
        </div>
      </div>

      {modal && (
        <Modal
          open
          title={modal.mode === 'create' ? 'واجب جديد' : 'تعديل الواجب'}
          onClose={() => !busy && setModal(null)}
          footer={
            <>
              <button type="button" className="btn btn-ghost" disabled={busy} onClick={() => setModal(null)}>إلغاء</button>
              <button type="button" className="btn btn-primary" disabled={busy} onClick={save}>
                {busy ? 'جارٍ الحفظ...' : 'حفظ'}
              </button>
            </>
          }
        >
          {formError && <div className="alert alert-danger">{formError}</div>}
          <div className="form-grid">
            <Field label="عنوان الواجب" required className="full">
              <input value={modal.data.title} onChange={(e) => setF('title', e.target.value)} placeholder="مثال: واجب الوحدة الثانية" />
            </Field>
            <Field label="المادة" required>
              <input value={modal.data.subject} onChange={(e) => setF('subject', e.target.value)} placeholder="مثال: العلوم" />
            </Field>
            <Field label="الفصل" required>
              <select value={modal.data.class_id} onChange={(e) => setF('class_id', e.target.value)}>
                <option value="">اختر الفصل</option>
                {classes.map((c) => (
                  <option key={c.id} value={c.id}>{classLabel(c)}</option>
                ))}
              </select>
            </Field>
            <Field label="موعد التسليم">
              <input type="date" value={modal.data.due_date} onChange={(e) => setF('due_date', e.target.value)} />
            </Field>
            <Field label="وصف الواجب / التعليمات" className="full">
              <textarea rows={4} value={modal.data.description} onChange={(e) => setF('description', e.target.value)} />
            </Field>
          </div>
        </Modal>
      )}

      {subs && (
        <Modal
          open
          size="lg"
          title={`تسليمات: ${subs.assignment.title}`}
          onClose={() => setSubs(null)}
        >
          {subs.loading ? (
            <Loading />
          ) : subs.students.length === 0 ? (
            <Empty title="لا يوجد طلاب" text="لا يوجد طلاب في الفصل المخصص لهذا الواجب." />
          ) : (
            <div className="table-wrap">
              <table className="table">
                <thead>
                  <tr>
                    <th>الطالب</th>
                    <th>رقم الطالب</th>
                    <th>الحالة</th>
                    <th>وقت التسليم</th>
                  </tr>
                </thead>
                <tbody>
                  {subs.students.map((s) => (
                    <tr key={s.student_id}>
                      <td>{s.full_name}</td>
                      <td dir="ltr">{s.student_number}</td>
                      <td>
                        <Badge tone={s.status === 'submitted' ? 'green' : 'amber'}>
                          {s.status === 'submitted' ? 'تم التسليم' : 'لم يسلّم'}
                        </Badge>
                      </td>
                      <td>{s.delivered_at ? fmtDateTime(s.delivered_at) : '—'}</td>
                    </tr>
                  ))}
                </tbody>
              </table>
            </div>
          )}
        </Modal>
      )}

      <Confirm
        open={!!confirmDel}
        title="حذف الواجب"
        message={confirmDel ? `سيتم حذف واجب «${confirmDel.title}» وسجلات التسليم المرتبطة به نهائياً. هل أنت متأكد؟` : ''}
        confirmText="حذف نهائي"
        tone="danger"
        busy={busy}
        onCancel={() => !busy && setConfirmDel(null)}
        onConfirm={doDelete}
      />
    </>
  );
}
