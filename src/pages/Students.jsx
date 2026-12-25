import React, { useCallback, useEffect, useMemo, useState } from 'react';
import { api, useLiveEvent } from '../api.js';
import { useAuth } from '../auth.jsx';
import { Loading, Empty, ErrorBox, Modal, Field, Confirm, useToast } from '../components/ui.jsx';
import Icon from '../components/icons.jsx';
import { GRADES, GRADE_NAMES, STUDENT_STATUS, classLabel, fmtDate, randomCode } from '../utils.js';

const EMPTY_STUDENT = {
  full_name: '',
  student_number: '',
  password: '',
  grade: 1,
  class_id: '',
  guardian_name: '',
  guardian_phone: '',
  guardian_relation: 'الأب',
  birth_date: '',
  address: '',
  notes: '',
  status: 'active',
};

export default function Students() {
  const { user } = useAuth();
  const toast = useToast();
  const isAdmin = user.role === 'admin';
  const [rows, setRows] = useState(null);
  const [classes, setClasses] = useState([]);
  const [error, setError] = useState('');
  const [filters, setFilters] = useState({ grade: '', class_id: '', status: '', search: '' });
  const [modal, setModal] = useState(null); // {mode:'create'|'edit', data}
  const [transfer, setTransfer] = useState(null); // student
  const [transferTo, setTransferTo] = useState('');
  const [confirmDel, setConfirmDel] = useState(null);
  const [detail, setDetail] = useState(null);
  const [busy, setBusy] = useState(false);
  const [formError, setFormError] = useState('');

  const load = useCallback(async () => {
    try {
      const q = new URLSearchParams();
      if (filters.grade) q.set('grade', filters.grade);
      if (filters.class_id) q.set('class_id', filters.class_id);
      if (filters.status) q.set('status', filters.status);
      if (filters.search.trim()) q.set('search', filters.search.trim());
      const [list, cls] = await Promise.all([api.get(`/students?${q.toString()}`), api.get('/classes')]);
      setRows(list);
      setClasses(cls);
      setError('');
    } catch (e) {
      setError(e.message || 'تعذر تحميل الطلاب');
    }
  }, [filters]);

  useEffect(() => {
    const t = setTimeout(load, filters.search ? 300 : 0);
    return () => clearTimeout(t);
  }, [load, filters.search]);

  useLiveEvent(['students', 'classes', 'users'], load);

  const classOptions = useMemo(
    () => classes.filter((c) => !filters.grade || c.grade === Number(filters.grade)),
    [classes, filters.grade]
  );

  const openCreate = () => {
    setFormError('');
    setModal({ mode: 'create', data: { ...EMPTY_STUDENT, student_number: randomCode(), password: randomCode(8), grade: filters.grade ? Number(filters.grade) : 1, class_id: filters.class_id || '' } });
  };

  const openEdit = (s) => {
    setFormError('');
    setModal({
      mode: 'edit',
      data: {
        ...EMPTY_STUDENT,
        ...s,
        birth_date: s.birth_date || '',
        guardian_name: s.guardian_name || '',
        guardian_phone: s.guardian_phone || '',
        guardian_relation: s.guardian_relation || '',
        address: s.address || '',
        notes: s.notes || '',
        class_id: s.class_id || '',
      },
    });
  };

  const saveStudent = async () => {
    const d = modal.data;
    setFormError('');
    if (!d.full_name.trim()) return setFormError('اسم الطالب مطلوب');
    if (!String(d.student_number).trim()) return setFormError('رقم الطالب مطلوب');
    if (modal.mode === 'create' && (!d.password || d.password.length < 6)) return setFormError('كلمة المرور يجب أن لا تقل عن 6 أحرف');
    setBusy(true);
    try {
      const payload = {
        full_name: d.full_name.trim(),
        student_number: String(d.student_number).trim(),
        grade: Number(d.grade),
        class_id: d.class_id || null,
        guardian_name: d.guardian_name,
        guardian_phone: d.guardian_phone,
        guardian_relation: d.guardian_relation,
        birth_date: d.birth_date || null,
        address: d.address,
        notes: d.notes,
        status: d.status,
      };
      if (modal.mode === 'create') {
        payload.password = d.password;
        await api.post('/students', payload);
        toast('تم إنشاء حساب الطالب بنجاح');
      } else {
        await api.patch(`/students/${modal.id}`, payload);
        toast('تم تحديث بيانات الطالب');
      }
      setModal(null);
      load();
    } catch (e) {
      setFormError(e.message || 'تعذر حفظ البيانات');
    } finally {
      setBusy(false);
    }
  };

  const resetPassword = async (s) => {
    setBusy(true);
    try {
      const res = await api.post(`/students/${s.id}/password`, {});
      toast(`تم تعيين كلمة مرور جديدة للطالب: ${res.password}`);
    } catch (e) {
      toast(e.message || 'تعذر إعادة تعيين كلمة المرور', 'error');
    } finally {
      setBusy(false);
    }
  };

  const doTransfer = async () => {
    if (!transferTo) return toast('اختر الفصل الجديد', 'error');
    setBusy(true);
    try {
      await api.post(`/students/${transfer.id}/transfer`, { to_class_id: transferTo });
      toast('تم نقل الطالب إلى الفصل الجديد');
      setTransfer(null);
      setTransferTo('');
      load();
    } catch (e) {
      toast(e.message || 'تعذر نقل الطالب', 'error');
    } finally {
      setBusy(false);
    }
  };

  const doDelete = async () => {
    setBusy(true);
    try {
      await api.delete(`/students/${confirmDel.id}`);
      toast('تم حذف الطالب وحسابه');
      setConfirmDel(null);
      load();
    } catch (e) {
      toast(e.message || 'تعذر حذف الطالب', 'error');
    } finally {
      setBusy(false);
    }
  };

  const toggleActive = async (s) => {
    setBusy(true);
    try {
      await api.patch(`/students/${s.id}`, { active: !s.login_active });
      toast(s.login_active ? 'تم إيقاف حساب الطالب' : 'تم تفعيل حساب الطالب');
      load();
    } catch (e) {
      toast(e.message || 'تعذر تعديل حالة الحساب', 'error');
    } finally {
      setBusy(false);
    }
  };

  const showDetail = async (s) => {
    setDetail({ student: s, loading: true });
    try {
      const d = await api.get(`/students/${s.id}`);
      setDetail({ student: s, loading: false, ...d });
    } catch (e) {
      toast(e.message || 'تعذر جلب تفاصيل الطالب', 'error');
      setDetail(null);
    }
  };

  if (error) return <ErrorBox error={error} onRetry={load} />;

  const modalClassOptions = modal
    ? classes.filter((c) => c.grade === Number(modal.data.grade))
    : [];
  const transferOptions = transfer
    ? classes.filter((c) => c.grade === transfer.grade && c.id !== transfer.class_id)
    : [];

  return (
    <>
      <div className="page-header">
        <div>
          <h1>{isAdmin ? 'إدارة الطلاب' : 'طلاب فصولي'}</h1>
          <p>
            {isAdmin
              ? 'إنشاء حسابات الطلاب بأرقام وكلمات مرور يدوية، وتعديل البيانات ونقل الطلاب بين الفصول.'
              : 'قائمة طلاب الفصول المسندة إليك.'}
          </p>
        </div>
        {isAdmin && (
          <div className="page-actions">
            <button className="btn btn-primary" onClick={openCreate}>
              <Icon name="plus" size={17} /> إضافة طالب
            </button>
          </div>
        )}
      </div>

      <div className="card">
        <div className="card-body">
          <div className="filters">
            <div className="field">
              <label>الصف</label>
              <select value={filters.grade} onChange={(e) => setFilters({ ...filters, grade: e.target.value, class_id: '' })}>
                <option value="">كل الصفوف</option>
                {GRADES.map((g) => (
                  <option key={g} value={g}>{GRADE_NAMES[g]}</option>
                ))}
              </select>
            </div>
            <div className="field">
              <label>الفصل</label>
              <select value={filters.class_id} onChange={(e) => setFilters({ ...filters, class_id: e.target.value })}>
                <option value="">كل الفصول</option>
                {classOptions.map((c) => (
                  <option key={c.id} value={c.id}>{classLabel(c)}</option>
                ))}
              </select>
            </div>
            <div className="field">
              <label>الحالة</label>
              <select value={filters.status} onChange={(e) => setFilters({ ...filters, status: e.target.value })}>
                <option value="">الكل</option>
                <option value="active">مستمر</option>
                <option value="transferred">منقول</option>
                <option value="withdrawn">منسحب</option>
              </select>
            </div>
            <div className="field" style={{ flex: 2, minWidth: 200 }}>
              <label>بحث</label>
              <input value={filters.search} onChange={(e) => setFilters({ ...filters, search: e.target.value })} placeholder="الاسم أو الرقم أو ولي الأمر" />
            </div>
          </div>
        </div>
      </div>

      <div className="card" style={{ marginTop: 16 }}>
        <div className="card-head">
          <h2><Icon name="students" size={18} /> الطلاب</h2>
          <span className="sub">{rows ? `${rows.length} طالب` : ''}</span>
        </div>
        <div className="card-body flush">
          {!rows ? (
            <Loading />
          ) : rows.length === 0 ? (
            <Empty
              title="لا يوجد طلاب"
              text={isAdmin ? 'ابدأ بإضافة أول طالب وتحديد رقمه وكلمة مروره.' : 'لم يتم تسجيل طلاب في فصولك بعد.'}
              icon="students"
            />
          ) : (
            <div className="table-wrap">
              <table>
                <thead>
                  <tr>
                    <th>اسم الطالب</th>
                    <th>رقم الطالب</th>
                    <th>الصف</th>
                    <th>الفصل</th>
                    <th>ولي الأمر</th>
                    <th>الحالة</th>
                    <th>الدخول</th>
                    <th>إجراءات</th>
                  </tr>
                </thead>
                <tbody>
                  {rows.map((s) => (
                    <tr key={s.id}>
                      <td>
                        <div className="cell-main">{s.full_name}</div>
                        <div className="cell-sub">{s.student_number}</div>
                      </td>
                      <td dir="ltr" className="num">{s.student_number}</td>
                      <td>{GRADE_NAMES[s.grade] || s.grade}</td>
                      <td>{s.class ? classLabel(s.class) : <span className="muted">غير مسجل</span>}</td>
                      <td>
                        {s.guardian_name || <span className="muted">—</span>}
                        {s.guardian_phone ? <div className="cell-sub" dir="ltr">{s.guardian_phone}</div> : null}
                      </td>
                      <td>
                        <span className={`badge ${s.status === 'active' ? 'badge-green' : s.status === 'transferred' ? 'badge-blue' : 'badge-gray'}`}>
                          {STUDENT_STATUS[s.status] || s.status}
                        </span>
                      </td>
                      <td>
                        <span className={`badge ${s.login_active ? 'badge-green' : 'badge-red'}`}>
                          {s.login_active ? 'مفعّل' : 'موقوف'}
                        </span>
                      </td>
                      <td className="actions-cell">
                        <button className="btn btn-ghost btn-sm" onClick={() => showDetail(s)} title="ملف الطالب">
                          <Icon name="profile" size={16} /> الملف
                        </button>
                        {isAdmin && (
                          <>
                            <button className="btn btn-ghost btn-sm" onClick={() => openEdit(s)} title="تعديل">
                              <Icon name="edit" size={16} />
                            </button>
                            <button className="btn btn-ghost btn-sm" onClick={() => resetPassword(s)} disabled={busy} title="إعادة تعيين كلمة المرور">
                              <Icon name="key" size={16} />
                            </button>
                            <button className="btn btn-ghost btn-sm" onClick={() => { setTransfer(s); setTransferTo(''); }} title="نقل لفصل آخر">
                              <Icon name="transfer" size={16} />
                            </button>
                            <button className="btn btn-ghost btn-sm" onClick={() => toggleActive(s)} disabled={busy} title={s.login_active ? 'إيقاف الحساب' : 'تفعيل الحساب'}>
                              <Icon name="lock" size={16} />
                            </button>
                            <button className="btn btn-ghost btn-sm" onClick={() => setConfirmDel(s)} title="حذف">
                              <Icon name="trash" size={16} />
                            </button>
                          </>
                        )}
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
          title={modal.mode === 'create' ? 'إضافة طالب جديد' : 'تعديل بيانات الطالب'}
          onClose={() => setModal(null)}
          wide
          footer={
            <>
              <button className="btn btn-ghost" onClick={() => setModal(null)} disabled={busy}>إلغاء</button>
              <button className="btn btn-primary" onClick={saveStudent} disabled={busy}>
                {busy ? 'جارٍ الحفظ...' : 'حفظ'}
              </button>
            </>
          }
        >
          <div className="form-grid">
            <Field label="اسم الطالب الكامل" required className="full">
              <input value={modal.data.full_name} onChange={(e) => setModal({ ...modal, data: { ...modal.data, full_name: e.target.value } })} />
            </Field>
            <Field label="رقم الطالب (يُستخدم للدخول)" required hint="يتكون من 3 أحرف على الأقل، أرقام أو حروف إنجليزية">
              <input dir="ltr" value={modal.data.student_number} onChange={(e) => setModal({ ...modal, data: { ...modal.data, student_number: e.target.value } })} />
            </Field>
            {modal.mode === 'create' ? (
              <Field label="كلمة المرور" required hint="6 أحرف على الأقل">
                <input dir="ltr" value={modal.data.password} onChange={(e) => setModal({ ...modal, data: { ...modal.data, password: e.target.value } })} />
              </Field>
            ) : (
              <Field label="الحالة">
                <select value={modal.data.status} onChange={(e) => setModal({ ...modal, data: { ...modal.data, status: e.target.value } })}>
                  <option value="active">مستمر</option>
                  <option value="transferred">منقول</option>
                  <option value="withdrawn">منسحب</option>
                </select>
              </Field>
            )}
            <Field label="الصف الدراسي" required>
              <select
                value={modal.data.grade}
                onChange={(e) => setModal({ ...modal, data: { ...modal.data, grade: Number(e.target.value), class_id: '' } })}
              >
                {GRADES.map((g) => (
                  <option key={g} value={g}>{GRADE_NAMES[g]}</option>
                ))}
              </select>
            </Field>
            <Field label="الفصل" hint={modal.data.grade <= 6 ? 'من الأول إلى السادس الابتدائي — ليس شرطاً' : 'اختر الفصل الدراسي'}>
              <select
                value={modal.data.class_id || ''}
                onChange={(e) => setModal({ ...modal, data: { ...modal.data, class_id: e.target.value } })}
              >
                <option value="">بدون فصل</option>
                {modalClassOptions.map((c) => (
                  <option key={c.id} value={c.id}>{classLabel(c)}</option>
                ))}
              </select>
            </Field>
            <Field label="اسم ولي الأمر">
              <input value={modal.data.guardian_name} onChange={(e) => setModal({ ...modal, data: { ...modal.data, guardian_name: e.target.value } })} />
            </Field>
            <Field label="صلة القرابة">
              <select value={modal.data.guardian_relation} onChange={(e) => setModal({ ...modal, data: { ...modal.data, guardian_relation: e.target.value } })}>
                <option value="الأب">الأب</option>
                <option value="الوالد">الوالد</option>
                <option value="الأم">الأم</option>
                <option value="الأخ">الأخ</option>
                <option value="الجد">الجد</option>
                <option value="أخرى">أخرى</option>
              </select>
            </Field>
            <Field label="هاتف ولي الأمر">
              <input dir="ltr" value={modal.data.guardian_phone} onChange={(e) => setModal({ ...modal, data: { ...modal.data, guardian_phone: e.target.value } })} />
            </Field>
            <Field label="تاريخ الميلاد">
              <input type="date" value={modal.data.birth_date} onChange={(e) => setModal({ ...modal, data: { ...modal.data, birth_date: e.target.value } })} />
            </Field>
            <Field label="العنوان" className="full">
              <input value={modal.data.address} onChange={(e) => setModal({ ...modal, data: { ...modal.data, address: e.target.value } })} />
            </Field>
            <Field label="ملاحظات" className="full">
              <textarea rows={2} value={modal.data.notes} onChange={(e) => setModal({ ...modal, data: { ...modal.data, notes: e.target.value } })} />
            </Field>
          </div>
          {modal.mode === 'edit' && modal.data.login_active === false && (
            <div className="alert alert-warn">حساب الدخول لهذا الطالب موقوف. يمكنك تفعيله من قائمة الطلاب.</div>
          )}
          {formError && <ErrorBox error={formError} />}
        </Modal>
      )}

      {transfer && (
        <Modal
          title="نقل الطالب إلى فصل آخر"
          onClose={() => setTransfer(null)}
          footer={
            <>
              <button className="btn btn-ghost" onClick={() => setTransfer(null)} disabled={busy}>إلغاء</button>
              <button className="btn btn-primary" onClick={doTransfer} disabled={busy || !transferTo}>
                {busy ? 'جارٍ النقل...' : 'تأكيد النقل'}
              </button>
            </>
          }
        >
          <p>
            الطالب: <strong>{transfer.full_name}</strong> — الصف: <strong>{GRADE_NAMES[transfer.grade]}</strong>
            <br />
            الفصل الحالي: <strong>{transfer.class ? classLabel(transfer.class) : 'بدون فصل'}</strong>
          </p>
          <Field label="الفصل الجديد" required hint="التنقل متاح بين فصول الصف نفسه">
            <select value={transferTo} onChange={(e) => setTransferTo(e.target.value)}>
              <option value="">اختر الفصل</option>
              {transferOptions.map((c) => (
                <option key={c.id} value={c.id}>{classLabel(c)} ({c.students_count} طالب)</option>
              ))}
            </select>
          </Field>
          {transferOptions.length === 0 && (
            <div className="alert alert-info">لا يوجد فصول أخرى في هذا الصف. أضف فصلاً جديداً من صفحة الفصول أولاً.</div>
          )}
        </Modal>
      )}

      {confirmDel && (
        <Confirm
          title="حذف الطالب"
          message={`هل أنت متأكد من حذف الطالب "${confirmDel.full_name}" وحساب الدخول الخاص به؟ سيُحذف سجل الحضور والدرجات المرتبط به ولا يمكن التراجع.`}
          confirmText="حذف نهائياً"
          danger
          busy={busy}
          onCancel={() => setConfirmDel(null)}
          onConfirm={doDelete}
        />
      )}

      {detail && (
        <Modal
          title="ملف الطالب"
          onClose={() => setDetail(null)}
          wide
          footer={<button className="btn btn-ghost" onClick={() => setDetail(null)}>إغلاق</button>}
        >
          <div className="kv">
            <div className="kv-item"><span>الاسم</span><strong>{detail.student.full_name}</strong></div>
            <div className="kv-item"><span>رقم الطالب</span><strong dir="ltr">{detail.student.student_number}</strong></div>
            <div className="kv-item"><span>الصف</span><strong>{GRADE_NAMES[detail.student.grade]}</strong></div>
            <div className="kv-item"><span>الفصل</span><strong>{detail.student.class ? classLabel(detail.student.class) : 'بدون فصل'}</strong></div>
            <div className="kv-item"><span>ولي الأمر</span><strong>{detail.student.guardian_name || '—'}</strong></div>
            <div className="kv-item"><span>الهاتف</span><strong dir="ltr">{detail.student.guardian_phone || '—'}</strong></div>
            <div className="kv-item"><span>الحالة</span><strong>{STUDENT_STATUS[detail.student.status] || detail.student.status}</strong></div>
            <div className="kv-item"><span>تاريخ التسجيل</span><strong>{fmtDate(detail.student.created_at)}</strong></div>
          </div>
          {detail.loading ? (
            <Loading label="جارٍ تحميل سجل النقل..." />
          ) : (
            <>
              <h3 style={{ margin: '16px 0 8px', fontSize: 15 }}>سجل التنقلات بين الفصول</h3>
              {detail.transfers && detail.transfers.length > 0 ? (
                <div className="table-wrap">
                  <table>
                    <thead>
                      <tr><th>التاريخ</th><th>من فصل</th><th>إلى فصل</th><th>بواسطة</th></tr>
                    </thead>
                    <tbody>
                      {detail.transfers.map((t) => (
                        <tr key={t.id}>
                          <td>{fmtDate(t.created_at)}</td>
                          <td>{t.from_class ? classLabel(t.from_class) : 'بدون فصل'}</td>
                          <td>{t.to_class ? classLabel(t.to_class) : 'بدون فصل'}</td>
                          <td>{t.by_name || 'المدير'}</td>
                        </tr>
                      ))}
                    </tbody>
                  </table>
                </div>
              ) : (
                <p className="muted">لا توجد عمليات نقل سابقة.</p>
              )}
            </>
          )}
        </Modal>
      )}
    </>
  );
}
