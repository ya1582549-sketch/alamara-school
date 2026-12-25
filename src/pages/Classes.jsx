import React, { useCallback, useEffect, useMemo, useState } from 'react';
import { api, useRealtime } from '../api.js';
import { useAuth } from '../auth.jsx';
import { Loading, Empty, ErrorBox, Modal, Field, Confirm, useToast, PageHeader } from '../components/ui.jsx';
import Icon from '../components/icons.jsx';
import { Link } from 'react-router-dom';
import { GRADES, gradeName, classLabel } from '../utils.js';

const DEFAULT_YEAR = '1447هـ - 2026م';
const EMPTY = { grade: 1, section: '', academic_year: DEFAULT_YEAR, room: '', homeroom_teacher_id: '' };

export default function Classes() {
  const { user } = useAuth();
  const isAdmin = user?.role === 'admin';
  const toast = useToast();
  const [rows, setRows] = useState(null);
  const [teachers, setTeachers] = useState([]);
  const [gradeFilter, setGradeFilter] = useState('');
  const [error, setError] = useState('');
  const [modal, setModal] = useState(null);
  const [formError, setFormError] = useState('');
  const [confirmDel, setConfirmDel] = useState(null);
  const [busy, setBusy] = useState(false);

  const load = useCallback(async () => {
    try {
      const cls = await api.get('/classes');
      setRows(cls || []);
      setError('');
    } catch (e) {
      setError(e.message || 'تعذر جلب الفصول');
    }
  }, []);

  const loadTeachers = useCallback(async () => {
    if (!isAdmin) return;
    try {
      const list = await api.get('/teachers');
      setTeachers(list || []);
    } catch {
      setTeachers([]);
    }
  }, [isAdmin]);

  useEffect(() => {
    load();
    loadTeachers();
  }, [load, loadTeachers]);

  useRealtime(['classes', 'students', 'teaching', 'teachers'], load);

  const filtered = useMemo(() => {
    if (!rows) return [];
    return gradeFilter ? rows.filter((c) => Number(c.grade) === Number(gradeFilter)) : rows;
  }, [rows, gradeFilter]);

  const byGrade = useMemo(() => {
    const map = new Map();
    filtered.forEach((c) => {
      const g = Number(c.grade);
      if (!map.has(g)) map.set(g, []);
      map.get(g).push(c);
    });
    return [...map.entries()].sort((a, b) => a[0] - b[0]);
  }, [filtered]);

  const openCreate = () => {
    setFormError('');
    setModal({ mode: 'create', data: { ...EMPTY } });
  };

  const openEdit = (c) => {
    setFormError('');
    setModal({
      mode: 'edit',
      id: c.id,
      data: {
        grade: c.grade,
        section: c.section,
        academic_year: c.academic_year || DEFAULT_YEAR,
        room: c.room || '',
        homeroom_teacher_id: c.homeroom_teacher_id || '',
      },
    });
  };

  const save = async () => {
    const d = modal.data;
    setFormError('');
    if (!String(d.section).trim()) return setFormError('اسم الشعبة مطلوب (مثال: أ)');
    setBusy(true);
    try {
      const payload = {
        grade: Number(d.grade),
        section: String(d.section).trim(),
        academic_year: d.academic_year || DEFAULT_YEAR,
        room: d.room || '',
        homeroom_teacher_id: d.homeroom_teacher_id || null,
      };
      if (modal.mode === 'create') {
        await api.post('/classes', payload);
        toast.success('تم إنشاء الفصل بنجاح');
      } else {
        await api.patch(`/classes/${modal.id}`, payload);
        toast.success('تم تحديث بيانات الفصل');
      }
      setModal(null);
      load();
    } catch (e) {
      setFormError(e.message || 'تعذر حفظ الفصل');
    } finally {
      setBusy(false);
    }
  };

  const doDelete = async () => {
    setBusy(true);
    try {
      await api.del(`/classes/${confirmDel.id}`);
      toast.success('تم حذف الفصل');
      setConfirmDel(null);
      load();
    } catch (e) {
      toast.error(e.message || 'تعذر حذف الفصل');
    } finally {
      setBusy(false);
    }
  };

  if (error) return <ErrorBox error={error} onRetry={load} />;

  return (
    <>
      <PageHeader
        title="إدارة الفصول"
        subtitle="فصول الصفوف من الأول الابتدائي إلى الثالث المتوسط، مع مربي الفصل وعدد الطلاب."
        actions={
          isAdmin && (
            <button className="btn btn-primary" onClick={openCreate}>
              <Icon name="plus" size={17} /> إنشاء فصل
            </button>
          )
        }
      />

      <div className="card" style={{ marginBottom: 16 }}>
        <div className="card-body">
          <div className="form-grid">
            <Field label="تصفية حسب الصف">
              <select value={gradeFilter} onChange={(e) => setGradeFilter(e.target.value)}>
                <option value="">جميع الصفوف</option>
                {GRADES.map((g) => (
                  <option key={g} value={g}>{gradeName(g)}</option>
                ))}
              </select>
            </Field>
          </div>
        </div>
      </div>

      {!rows ? (
        <Loading />
      ) : filtered.length === 0 ? (
        <div className="card">
          <Empty
            title="لا توجد فصول"
            text={isAdmin ? 'ابدأ بإنشاء فصول الصفوف (شعبة أ، ب، ...) ثم أضف الطلاب وعيّن مربي الفصل.' : 'لا توجد فصول مسندة إليك حالياً.'}
            icon="classes"
          >
            {isAdmin && (
              <button className="btn btn-primary" onClick={openCreate}>
                <Icon name="plus" size={17} /> إنشاء فصل
              </button>
            )}
          </Empty>
        </div>
      ) : (
        byGrade.map(([g, list]) => (
          <div className="card" key={g} style={{ marginBottom: 16 }}>
            <div className="card-head">
              <h2><Icon name="classes" size={18} /> {gradeName(g)}</h2>
              <span className="sub">{list.length} فصل · {list.reduce((a, c) => a + (c.students_count || 0), 0)} طالب</span>
            </div>
            <div className="card-body flush">
              <div className="table-wrap">
                <table>
                  <thead>
                    <tr>
                      <th>الشعبة</th>
                      <th>العام الدراسي</th>
                      <th>مربي الفصل</th>
                      <th>القاعة</th>
                      <th>عدد الطلاب</th>
                      {isAdmin && <th>إجراءات</th>}
                    </tr>
                  </thead>
                  <tbody>
                    {list.map((c) => (
                      <tr key={c.id}>
                        <td>
                          <div className="cell-main">{classLabel(c)}</div>
                        </td>
                        <td>{c.academic_year || '—'}</td>
                        <td>{c.homeroom?.full_name || <span className="muted">غير محدد</span>}</td>
                        <td>{c.room || <span className="muted">—</span>}</td>
                        <td>
                          <span className="badge badge-blue">{c.students_count || 0} طالب</span>
                        </td>
                        {isAdmin && (
                          <td className="actions-cell">
                            <button className="btn btn-ghost btn-sm" onClick={() => openEdit(c)} title="تعديل">
                              <Icon name="edit" size={16} />
                            </button>
                            <button className="btn btn-ghost btn-sm" onClick={() => setConfirmDel(c)} title="حذف">
                              <Icon name="trash" size={16} />
                            </button>
                          </td>
                        )}
                      </tr>
                    ))}
                  </tbody>
                </table>
              </div>
            </div>
          </div>
        ))
      )}

      {rows && rows.length > 0 && isAdmin && (
        <div className="alert alert-info">
          <Icon name="info" size={17} />
          <span>
            لنقل طالب بين الفصول استخدم صفحة <Link to="/students">إدارة الطلاب</Link> وزر «نقل» في صف الطالب.
          </span>
        </div>
      )}

      {modal && (
        <Modal
          open
          size="md"
          title={modal.mode === 'create' ? 'إنشاء فصل جديد' : 'تعديل بيانات الفصل'}
          onClose={() => setModal(null)}
          footer={
            <>
              <button className="btn btn-ghost" onClick={() => setModal(null)} disabled={busy}>إلغاء</button>
              <button className="btn btn-primary" onClick={save} disabled={busy}>
                {busy ? 'جارٍ الحفظ...' : 'حفظ'}
              </button>
            </>
          }
        >
          <div className="form-grid">
            <Field label="الصف الدراسي" required>
              <select value={modal.data.grade} onChange={(e) => setModal({ ...modal, data: { ...modal.data, grade: Number(e.target.value) } })}>
                {GRADES.map((g) => (
                  <option key={g} value={g}>{gradeName(g)}</option>
                ))}
              </select>
            </Field>
            <Field label="اسم الشعبة" required hint="مثال: أ، ب، ج">
              <input value={modal.data.section} onChange={(e) => setModal({ ...modal, data: { ...modal.data, section: e.target.value } })} />
            </Field>
            <Field label="العام الدراسي">
              <input value={modal.data.academic_year} onChange={(e) => setModal({ ...modal, data: { ...modal.data, academic_year: e.target.value } })} />
            </Field>
            <Field label="القاعة / رقم الفصل">
              <input value={modal.data.room} onChange={(e) => setModal({ ...modal, data: { ...modal.data, room: e.target.value } })} />
            </Field>
            <Field label="مربي الفصل (اختياري)" className="full">
              <select
                value={modal.data.homeroom_teacher_id}
                onChange={(e) => setModal({ ...modal, data: { ...modal.data, homeroom_teacher_id: e.target.value } })}
              >
                <option value="">بدون</option>
                {teachers.map((t) => (
                  <option key={t.profile_id} value={t.profile_id}>
                    {t.profile?.full_name || t.full_name || 'معلم'}
                  </option>
                ))}
              </select>
            </Field>
          </div>
          {formError && <ErrorBox error={formError} />}
        </Modal>
      )}

      <Confirm
        open={!!confirmDel}
        title="حذف الفصل"
        message={confirmDel ? `سيتم حذف الفصل "${classLabel(confirmDel)}". لا يمكن حذف فصل يحتوي على طلاب — انقلهم أولاً.` : ''}
        confirmText="حذف الفصل"
        tone="danger"
        busy={busy}
        onCancel={() => setConfirmDel(null)}
        onConfirm={doDelete}
      />
    </>
  );
}
