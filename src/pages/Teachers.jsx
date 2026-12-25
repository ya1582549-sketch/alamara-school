import React, { useCallback, useEffect, useMemo, useState } from 'react';
import { api, useRealtime } from '../api.js';
import { Loading, Empty, ErrorBox, Modal, Field, Confirm, useToast, PageHeader } from '../components/ui.jsx';
import Icon from '../components/icons.jsx';
import { classLabel, fmtDate, randomCode } from '../utils.js';

const EMPTY_TEACHER = {
  full_name: '',
  login_code: '',
  password: '',
  phone: '',
  specialization: '',
  qualification: '',
  hire_date: '',
  notes: '',
};

export default function Teachers() {
  const toast = useToast();
  const [rows, setRows] = useState(null);
  const [classes, setClasses] = useState([]);
  const [error, setError] = useState('');
  const [search, setSearch] = useState('');
  const [modal, setModal] = useState(null);
  const [formError, setFormError] = useState('');
  const [assign, setAssign] = useState(null); // teacher
  const [assignForm, setAssignForm] = useState({ class_id: '', subject: '' });
  const [pwdModal, setPwdModal] = useState(null);
  const [pwdValue, setPwdValue] = useState('');
  const [pwdResult, setPwdResult] = useState('');
  const [confirmDel, setConfirmDel] = useState(null);
  const [busy, setBusy] = useState(false);

  const load = useCallback(async () => {
    try {
      const [list, cls] = await Promise.all([api.get('/teachers'), api.get('/classes')]);
      setRows(list || []);
      setClasses(cls || []);
      setError('');
    } catch (e) {
      setError(e.message || 'تعذر تحميل المعلمين');
    }
  }, []);

  useEffect(() => {
    load();
  }, [load]);

  useRealtime(['teachers', 'classes', 'users'], load);

  const classMap = useMemo(() => new Map(classes.map((c) => [c.id, c])), [classes]);
  const filtered = useMemo(() => {
    if (!rows) return [];
    const q = search.trim().toLowerCase();
    if (!q) return rows;
    return rows.filter((t) => {
      const hay = `${t.profile?.full_name || ''} ${t.profile?.login_code || ''} ${t.specialization || ''}`.toLowerCase();
      return hay.includes(q);
    });
  }, [rows, search]);

  const openCreate = () => {
    setFormError('');
    setModal({ mode: 'create', data: { ...EMPTY_TEACHER, login_code: randomCode(5).toLowerCase(), password: randomCode(8) } });
  };

  const openEdit = (t) => {
    setFormError('');
    setModal({
      mode: 'edit',
      id: t.id,
      data: {
        full_name: t.profile?.full_name || '',
        login_code: t.profile?.login_code || '',
        phone: t.profile?.phone || '',
        specialization: t.specialization || '',
        qualification: t.qualification || '',
        hire_date: t.hire_date || '',
        notes: t.notes || '',
      },
    });
  };

  const save = async () => {
    const d = modal.data;
    setFormError('');
    if (!String(d.full_name).trim()) return setFormError('اسم المعلم مطلوب');
    if (modal.mode === 'create') {
      if (!String(d.login_code).trim()) return setFormError('اسم المستخدم مطلوب');
      if (!d.password || d.password.length < 6) return setFormError('كلمة المرور يجب أن لا تقل عن 6 أحرف');
    }
    setBusy(true);
    try {
      if (modal.mode === 'create') {
        await api.post('/teachers', {
          full_name: d.full_name.trim(),
          login_code: String(d.login_code).trim(),
          password: d.password,
          phone: d.phone,
          specialization: d.specialization,
          qualification: d.qualification,
          hire_date: d.hire_date || null,
          notes: d.notes,
        });
        toast.success('تم إنشاء حساب المعلم بنجاح');
      } else {
        await api.patch(`/teachers/${modal.id}`, {
          full_name: d.full_name.trim(),
          phone: d.phone,
          specialization: d.specialization,
          qualification: d.qualification,
          hire_date: d.hire_date || null,
          notes: d.notes,
        });
        toast.success('تم تحديث بيانات المعلم');
      }
      setModal(null);
      load();
    } catch (e) {
      setFormError(e.message || 'تعذر حفظ البيانات');
    } finally {
      setBusy(false);
    }
  };

  const toggleActive = async (t) => {
    setBusy(true);
    try {
      await api.patch(`/teachers/${t.id}`, { active: !(t.profile?.active !== false) });
      toast.success(t.profile?.active !== false ? 'تم إيقاف حساب المعلم' : 'تم تفعيل حساب المعلم');
      load();
    } catch (e) {
      toast.error(e.message || 'تعذر تعديل حالة الحساب');
    } finally {
      setBusy(false);
    }
  };

  const openPassword = (t) => {
    setPwdModal(t);
    setPwdValue(randomCode(8));
    setPwdResult('');
  };

  const savePassword = async () => {
    if (!pwdValue || pwdValue.length < 6) return toast.error('كلمة المرور يجب أن لا تقل عن 6 أحرف');
    setBusy(true);
    try {
      await api.post(`/teachers/${pwdModal.id}/password`, { password: pwdValue });
      setPwdResult(pwdValue);
      toast.success('تم تعيين كلمة المرور الجديدة');
    } catch (e) {
      toast.error(e.message || 'تعذر تغيير كلمة المرور');
    } finally {
      setBusy(false);
    }
  };

  const doDelete = async () => {
    setBusy(true);
    try {
      await api.del(`/teachers/${confirmDel.id}`);
      toast.success('تم حذف حساب المعلم');
      setConfirmDel(null);
      load();
    } catch (e) {
      toast.error(e.message || 'تعذر حذف المعلم');
    } finally {
      setBusy(false);
    }
  };

  const openAssign = (t) => {
    setAssign(t);
    setAssignForm({ class_id: '', subject: '' });
  };

  const saveAssign = async () => {
    if (!assignForm.class_id) return toast.error('اختر الفصل');
    if (!String(assignForm.subject).trim()) return toast.error('اكتب اسم المادة');
    setBusy(true);
    try {
      await api.post('/teaching', { teacher_id: assign.profile_id, class_id: assignForm.class_id, subject: assignForm.subject.trim() });
      toast.success('تم إسناد المادة والفصل للمعلم');
      setAssignForm({ class_id: '', subject: '' });
      load();
    } catch (e) {
      toast.error(e.message || 'تعذر إسناد المعلم');
    } finally {
      setBusy(false);
    }
  };

  const removeAssign = async (a) => {
    setBusy(true);
    try {
      await api.del(`/teaching/${a.id}`);
      toast.success('تم إلغاء الإسناد');
      load();
    } catch (e) {
      toast.error(e.message || 'تعذر إلغاء الإسناد');
    } finally {
      setBusy(false);
    }
  };

  if (error) return <ErrorBox error={error} onRetry={load} />;

  return (
    <>
      <PageHeader
        title="إدارة المعلمين"
        subtitle="إنشاء حسابات المعلمين، إسناد الفصول والمواد، وإدارة كلمات المرور."
        actions={
          <button className="btn btn-primary" onClick={openCreate}>
            <Icon name="plus" size={17} /> إضافة معلم
          </button>
        }
      />

      <div className="card" style={{ marginBottom: 16 }}>
        <div className="card-body">
          <Field label="بحث">
            <input value={search} onChange={(e) => setSearch(e.target.value)} placeholder="اسم المعلم أو اسم المستخدم أو التخصص" />
          </Field>
        </div>
      </div>

      <div className="card">
        <div className="card-head">
          <h2><Icon name="teachers" size={18} /> المعلمون</h2>
          <span className="sub">{rows ? `${filtered.length} معلم` : ''}</span>
        </div>
        <div className="card-body flush">
          {!rows ? (
            <Loading />
          ) : filtered.length === 0 ? (
            <Empty
              title="لا يوجد معلمون"
              text="أضف المعلمين وأنشئ حسابات دخولهم ثم أسند لهم الفصول والمواد."
              icon="teachers"
            />
          ) : (
            <div className="table-wrap">
              <table>
                <thead>
                  <tr>
                    <th>المعلم</th>
                    <th>اسم المستخدم</th>
                    <th>التخصص</th>
                    <th>الفصول والمواد</th>
                    <th>الحالة</th>
                    <th>إجراءات</th>
                  </tr>
                </thead>
                <tbody>
                  {filtered.map((t) => {
                    const active = t.profile?.active !== false;
                    return (
                      <tr key={t.id}>
                        <td>
                          <div className="cell-main">{t.profile?.full_name || '—'}</div>
                          <div className="cell-sub">{t.profile?.phone || ''}</div>
                        </td>
                        <td dir="ltr" className="num">{t.profile?.login_code || '—'}</td>
                        <td>{t.specialization || <span className="muted">—</span>}</td>
                        <td>
                          {t.assignments && t.assignments.length ? (
                            <div style={{ display: 'flex', flexWrap: 'wrap', gap: 6 }}>
                              {t.assignments.map((a) => (
                                <span className="badge badge-blue" key={a.id}>
                                  {a.class ? classLabel(a.class) : '—'} · {a.subject}
                                </span>
                              ))}
                            </div>
                          ) : (
                            <span className="muted">بدون إسناد</span>
                          )}
                        </td>
                        <td>
                          <span className={`badge ${active ? 'badge-green' : 'badge-red'}`}>
                            {active ? 'مفعّل' : 'موقوف'}
                          </span>
                        </td>
                        <td className="actions-cell">
                          <button className="btn btn-ghost btn-sm" onClick={() => openEdit(t)} title="تعديل">
                            <Icon name="edit" size={16} />
                          </button>
                          <button className="btn btn-ghost btn-sm" onClick={() => openAssign(t)} title="إسناد فصل ومادة">
                            <Icon name="classes" size={16} />
                          </button>
                          <button className="btn btn-ghost btn-sm" onClick={() => openPassword(t)} title="تغيير كلمة المرور">
                            <Icon name="key" size={16} />
                          </button>
                          <button className="btn btn-ghost btn-sm" onClick={() => toggleActive(t)} disabled={busy} title={active ? 'إيقاف الحساب' : 'تفعيل الحساب'}>
                            <Icon name="lock" size={16} />
                          </button>
                          <button className="btn btn-ghost btn-sm" onClick={() => setConfirmDel(t)} title="حذف">
                            <Icon name="trash" size={16} />
                          </button>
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
          size="lg"
          title={modal.mode === 'create' ? 'إضافة معلم جديد' : 'تعديل بيانات المعلم'}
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
            <Field label="اسم المعلم الكامل" required className="full">
              <input value={modal.data.full_name} onChange={(e) => setModal({ ...modal, data: { ...modal.data, full_name: e.target.value } })} />
            </Field>
            <Field label="اسم المستخدم (للدخول)" required hint="3 أحرف على الأقل، أرقام أو حروف إنجليزية">
              <input
                dir="ltr"
                value={modal.data.login_code}
                disabled={modal.mode === 'edit'}
                onChange={(e) => setModal({ ...modal, data: { ...modal.data, login_code: e.target.value } })}
              />
            </Field>
            {modal.mode === 'create' ? (
              <Field label="كلمة المرور" required hint="6 أحرف على الأقل">
                <input dir="ltr" value={modal.data.password} onChange={(e) => setModal({ ...modal, data: { ...modal.data, password: e.target.value } })} />
              </Field>
            ) : (
              <Field label="رقم الهاتف">
                <input dir="ltr" value={modal.data.phone} onChange={(e) => setModal({ ...modal, data: { ...modal.data, phone: e.target.value } })} />
              </Field>
            )}
            {modal.mode === 'create' && (
              <Field label="رقم الهاتف">
                <input dir="ltr" value={modal.data.phone} onChange={(e) => setModal({ ...modal, data: { ...modal.data, phone: e.target.value } })} />
              </Field>
            )}
            <Field label="التخصص">
              <input value={modal.data.specialization} onChange={(e) => setModal({ ...modal, data: { ...modal.data, specialization: e.target.value } })} />
            </Field>
            <Field label="المؤهل العلمي">
              <input value={modal.data.qualification} onChange={(e) => setModal({ ...modal, data: { ...modal.data, qualification: e.target.value } })} />
            </Field>
            <Field label="تاريخ التعيين">
              <input type="date" value={modal.data.hire_date || ''} onChange={(e) => setModal({ ...modal, data: { ...modal.data, hire_date: e.target.value } })} />
            </Field>
            <Field label="ملاحظات" className="full">
              <textarea rows={2} value={modal.data.notes} onChange={(e) => setModal({ ...modal, data: { ...modal.data, notes: e.target.value } })} />
            </Field>
          </div>
          {formError && <ErrorBox error={formError} />}
        </Modal>
      )}

      {assign && (
        <Modal
          open
          size="lg"
          title={`إسناد الفصول والمواد — ${assign.profile?.full_name || ''}`}
          onClose={() => setAssign(null)}
          footer={<button className="btn btn-ghost" onClick={() => setAssign(null)}>إغلاق</button>}
        >
          <div className="table-wrap" style={{ marginBottom: 16 }}>
            <table>
              <thead>
                <tr><th>الفصل</th><th>المادة</th><th>إجراء</th></tr>
              </thead>
              <tbody>
                {(assign.assignments || []).length === 0 ? (
                  <tr><td colSpan={3} className="muted">لا توجد إسنادات حالياً.</td></tr>
                ) : (
                  assign.assignments.map((a) => {
                    const c = classMap.get(a.class_id) || a.class;
                    return (
                      <tr key={a.id}>
                        <td>{c ? classLabel(c) : '—'}</td>
                        <td>{a.subject}</td>
                        <td>
                          <button className="btn btn-ghost btn-sm" onClick={() => removeAssign(a)} disabled={busy}>
                            <Icon name="trash" size={15} />
                          </button>
                        </td>
                      </tr>
                    );
                  })
                )}
              </tbody>
            </table>
          </div>
          <div className="form-grid">
            <Field label="الفصل" required>
              <select value={assignForm.class_id} onChange={(e) => setAssignForm({ ...assignForm, class_id: e.target.value })}>
                <option value="">اختر الفصل</option>
                {classes.map((c) => (
                  <option key={c.id} value={c.id}>{classLabel(c)}</option>
                ))}
              </select>
            </Field>
            <Field label="المادة الدراسية" required>
              <input value={assignForm.subject} onChange={(e) => setAssignForm({ ...assignForm, subject: e.target.value })} placeholder="مثال: الرياضيات" />
            </Field>
          </div>
          <div style={{ marginTop: 14 }}>
            <button className="btn btn-primary" onClick={saveAssign} disabled={busy}>
              <Icon name="plus" size={16} /> إضافة إسناد
            </button>
          </div>
        </Modal>
      )}

      {pwdModal && (
        <Modal
          open
          size="sm"
          title="تعيين كلمة مرور جديدة"
          onClose={() => setPwdModal(null)}
          footer={
            <>
              <button className="btn btn-ghost" onClick={() => setPwdModal(null)} disabled={busy}>إغلاق</button>
              <button className="btn btn-primary" onClick={savePassword} disabled={busy}>
                {busy ? 'جارٍ الحفظ...' : 'حفظ كلمة المرور'}
              </button>
            </>
          }
        >
          <p>
            المعلم: <strong>{pwdModal.profile?.full_name}</strong> — اسم المستخدم: <strong dir="ltr">{pwdModal.profile?.login_code}</strong>
          </p>
          <Field label="كلمة المرور الجديدة" required hint="6 أحرف على الأقل">
            <input dir="ltr" value={pwdValue} onChange={(e) => setPwdValue(e.target.value)} />
          </Field>
          {pwdResult && (
            <div className="alert alert-success">
              تم الحفظ. كلمة المرور: <strong dir="ltr">{pwdResult}</strong> — انسخها وسلّمها للمعلم، لن تظهر مرة أخرى.
            </div>
          )}
        </Modal>
      )}

      <Confirm
        open={!!confirmDel}
        title="حذف حساب المعلم"
        message={confirmDel ? `هل أنت متأكد من حذف حساب المعلم "${confirmDel.profile?.full_name || ''}"؟ سيُلغى تسجيل دخوله ولا يمكن التراجع.` : ''}
        confirmText="حذف نهائياً"
        tone="danger"
        busy={busy}
        onCancel={() => setConfirmDel(null)}
        onConfirm={doDelete}
      />
    </>
  );
}
