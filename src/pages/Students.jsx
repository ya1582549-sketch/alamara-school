import React, { useCallback, useEffect, useMemo, useState } from 'react';
import { api, useRealtime } from '../api.js';
import { useAuth } from '../auth.jsx';
import { Loading, Empty, ErrorBox, Modal, Field, Confirm, useToast, PageHeader, Badge } from '../components/ui.jsx';
import { GRADES, GRADE_NAMES, STUDENT_STATUS, STATUS_TONE, classLabel, gradeName, fmtDate, fmtDateTime, randomCode } from '../utils.js';

const EMPTY = {
  full_name: '',
  student_number: '',
  password: '',
  grade: 1,
  class_id: '',
  status: 'active',
  guardian_name: '',
  guardian_relation: '',
  guardian_phone: '',
  birth_date: '',
  address: '',
  notes: '',
};

const RELATIONS = ['الأب', 'الأم', 'الأخ', 'الأخت', 'الجد', 'العم', 'أخرى'];

export default function Students() {
  const { user } = useAuth();
  const isAdmin = user.role === 'admin';
  const toast = useToast();

  const [rows, setRows] = useState([]);
  const [classes, setClasses] = useState([]);
  const [loading, setLoading] = useState(true);
  const [error, setError] = useState(null);
  const [q, setQ] = useState('');
  const [grade, setGrade] = useState('');
  const [classId, setClassId] = useState('');
  const [status, setStatus] = useState('');

  const [modal, setModal] = useState(null);
  const [formError, setFormError] = useState('');
  const [busy, setBusy] = useState(false);
  const [transfer, setTransfer] = useState(null);
  const [transferTo, setTransferTo] = useState('');
  const [transferReason, setTransferReason] = useState('');
  const [pwdInfo, setPwdInfo] = useState(null);
  const [confirmDel, setConfirmDel] = useState(null);
  const [detail, setDetail] = useState(null);

  const load = useCallback(async () => {
    try {
      const [list, cls] = await Promise.all([api.get('/students'), api.get('/classes')]);
      setRows(Array.isArray(list) ? list : []);
      setClasses(Array.isArray(cls) ? cls : []);
      setError(null);
    } catch (e) {
      setError(e.message || 'تعذر تحميل البيانات');
    } finally {
      setLoading(false);
    }
  }, []);

  useEffect(() => {
    load();
  }, [load]);

  useRealtime(['students', 'classes', 'users'], load);

  const classOptions = useMemo(
    () => classes.filter((c) => !grade || c.grade === Number(grade)),
    [classes, grade]
  );

  const filtered = useMemo(() => {
    const term = q.trim().toLowerCase();
    return rows.filter((s) => {
      if (grade && Number(s.grade) !== Number(grade)) return false;
      if (classId && s.class_id !== classId) return false;
      if (status && s.status !== status) return false;
      if (!term) return true;
      return [s.full_name, s.student_number, s.guardian_name, s.guardian_phone]
        .some((v) => String(v || '').toLowerCase().includes(term));
    });
  }, [rows, q, grade, classId, status]);

  const openCreate = () => {
    setFormError('');
    setModal({
      mode: 'create',
      data: {
        ...EMPTY,
        student_number: randomCode(6),
        password: randomCode(8),
        grade: grade ? Number(grade) : 1,
        class_id: classId || '',
      },
    });
  };

  const openEdit = (s) => {
    setFormError('');
    setModal({
      mode: 'edit',
      id: s.id,
      originalNumber: s.student_number,
      data: {
        ...EMPTY,
        full_name: s.full_name || '',
        student_number: s.student_number || '',
        grade: Number(s.grade) || 1,
        class_id: s.class_id || '',
        status: s.status || 'active',
        guardian_name: s.guardian_name || '',
        guardian_relation: s.guardian_relation || '',
        guardian_phone: s.guardian_phone || '',
        birth_date: s.birth_date ? String(s.birth_date).slice(0, 10) : '',
        address: s.address || '',
        notes: s.notes || '',
      },
    });
  };

  const setF = (key, value) => setModal((m) => ({ ...m, data: { ...m.data, [key]: value } }));

  const saveStudent = async () => {
    const d = modal.data;
    setFormError('');
    if (!d.full_name.trim()) return setFormError('اسم الطالب مطلوب');
    if (!String(d.student_number).trim()) return setFormError('رقم الطالب مطلوب');
    if (modal.mode === 'create' && (!d.password || d.password.length < 6)) {
      return setFormError('كلمة المرور يجب أن لا تقل عن 6 أحرف');
    }
    if (d.birth_date && !/^\d{4}-\d{2}-\d{2}$/.test(d.birth_date)) return setFormError('تاريخ الميلاد غير صحيح');
    setBusy(true);
    try {
      const base = {
        full_name: d.full_name.trim(),
        grade: Number(d.grade),
        class_id: d.class_id || null,
        guardian_name: d.guardian_name.trim(),
        guardian_relation: d.guardian_relation.trim(),
        guardian_phone: d.guardian_phone.trim(),
        birth_date: d.birth_date || null,
        address: d.address.trim(),
        notes: d.notes.trim(),
      };
      const num = String(d.student_number).trim();
      if (modal.mode === 'create') {
        await api.post('/students', { ...base, student_number: num, password: d.password });
        toast.success('تم إنشاء حساب الطالب بنجاح');
        setPwdInfo({ name: d.full_name.trim(), number: num, password: d.password, title: 'بيانات دخول الطالب الجديد' });
      } else {
        await api.patch(`/students/${modal.id}`, { ...base, status: d.status });
        if (num !== modal.originalNumber) await api.post(`/students/${modal.id}/number`, { student_number: num });
        toast.success('تم تحديث بيانات الطالب');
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
      const pwd = randomCode(8);
      await api.post(`/students/${s.id}/password`, { password: pwd });
      setPwdInfo({ name: s.full_name, number: s.student_number, password: pwd, title: 'كلمة المرور الجديدة' });
      toast.success('تم تعيين كلمة مرور جديدة للطالب');
    } catch (e) {
      toast.error(e.message || 'تعذر إعادة تعيين كلمة المرور');
    } finally {
      setBusy(false);
    }
  };

  const doTransfer = async () => {
    if (!transferTo) return toast.error('اختر الفصل الجديد');
    setBusy(true);
    try {
      await api.post(`/students/${transfer.id}/transfer`, { to_class_id: transferTo, reason: transferReason.trim() });
      toast.success('تم نقل الطالب إلى الفصل الجديد');
      setTransfer(null);
      setTransferTo('');
      setTransferReason('');
      load();
    } catch (e) {
      toast.error(e.message || 'تعذر نقل الطالب');
    } finally {
      setBusy(false);
    }
  };

  const doDelete = async () => {
    setBusy(true);
    try {
      await api.del(`/students/${confirmDel.id}`);
      toast.success('تم حذف الطالب وحسابه');
      setConfirmDel(null);
      load();
    } catch (e) {
      toast.error(e.message || 'تعذر حذف الطالب');
    } finally {
      setBusy(false);
    }
  };

  const toggleActive = async (s) => {
    setBusy(true);
    try {
      await api.patch(`/students/${s.id}`, { active: !s.login_active });
      toast.success(s.login_active ? 'تم إيقاف حساب الطالب' : 'تم تفعيل حساب الطالب');
      load();
    } catch (e) {
      toast.error(e.message || 'تعذر تعديل حالة الحساب');
    } finally {
      setBusy(false);
    }
  };

  const showDetail = async (s) => {
    setDetail({ student: s, transfers: [], loading: true });
    try {
      const d = await api.get(`/students/${s.id}`);
      setDetail({ student: { ...s, ...d }, transfers: Array.isArray(d.transfers) ? d.transfers : [], loading: false });
    } catch (e) {
      toast.error(e.message || 'تعذر جلب تفاصيل الطالب');
      setDetail(null);
    }
  };

  const copyText = async (text) => {
    try {
      await navigator.clipboard.writeText(text);
      toast.success('تم النسخ');
    } catch {
      toast.info(text);
    }
  };

  if (loading) return <Loading />;
  if (error) return <ErrorBox error={error} onRetry={load} />;

  const modalClassOptions = modal ? classes.filter((c) => c.grade === Number(modal.data.grade)) : [];
  const transferOptions = transfer ? classes.filter((c) => c.grade === transfer.grade && c.id !== transfer.class_id) : [];

  return (
    <>
      <PageHeader
        title={isAdmin ? 'إدارة الطلاب' : 'طلاب فصولي'}
        subtitle={
          isAdmin
            ? 'إنشاء حسابات الطلاب بأرقام وكلمات مرور يدوية، وتعديل البيانات ونقل الطلاب بين الفصول.'
            : 'قائمة طلاب الفصول المسندة إليك.'
        }
        actions={
          isAdmin ? (
            <button type="button" className="btn btn-primary" onClick={openCreate}>
              + إضافة طالب
            </button>
          ) : null
        }
      />

      <div className="card">
        <div className="card-head">
          <div className="filters">
            <div className="search-field">
              <input
                value={q}
                onChange={(e) => setQ(e.target.value)}
                placeholder="بحث بالاسم أو رقم الطالب أو ولي الأمر..."
                aria-label="بحث"
              />
            </div>
            <select value={grade} onChange={(e) => { setGrade(e.target.value); setClassId(''); }} aria-label="الصف">
              <option value="">كل الصفوف</option>
              {GRADES.map((g) => (
                <option key={g} value={g}>{GRADE_NAMES[g]}</option>
              ))}
            </select>
            <select value={classId} onChange={(e) => setClassId(e.target.value)} aria-label="الفصل">
              <option value="">كل الفصول</option>
              {classOptions.map((c) => (
                <option key={c.id} value={c.id}>{classLabel(c)}</option>
              ))}
            </select>
            <select value={status} onChange={(e) => setStatus(e.target.value)} aria-label="الحالة">
              <option value="">كل الحالات</option>
              {Object.entries(STUDENT_STATUS).map(([k, v]) => (
                <option key={k} value={k}>{v}</option>
              ))}
            </select>
          </div>
          <span className="badge badge-neutral">العدد: {filtered.length}</span>
        </div>

        <div className="card-body flush">
          {filtered.length === 0 ? (
            <Empty
              title="لا يوجد طلاب"
              text={isAdmin ? 'أضف أول طالب من زر «إضافة طالب» أو عدّل عوامل التصفية.' : 'لا يوجد طلاب في فصولك حالياً.'}
            />
          ) : (
            <div className="table-wrap">
              <table className="table">
                <thead>
                  <tr>
                    <th>الطالب</th>
                    <th>رقم الطالب</th>
                    <th>الصف</th>
                    <th>الفصل</th>
                    <th>ولي الأمر</th>
                    <th>الحالة</th>
                    <th>الحساب</th>
                    {isAdmin && <th>إجراءات</th>}
                  </tr>
                </thead>
                <tbody>
                  {filtered.map((s) => (
                    <tr key={s.id}>
                      <td>
                        <div className="cell-main">{s.full_name}</div>
                        {s.guardian_phone ? <div className="cell-sub">{s.guardian_phone}</div> : null}
                      </td>
                      <td><span className="k mono">{s.student_number}</span></td>
                      <td>{gradeName(s.grade)}</td>
                      <td>{s.class ? `شعبة ${s.class.section}` : '—'}</td>
                      <td>{s.guardian_name || '—'}</td>
                      <td>
                        <Badge tone={STATUS_TONE[s.status] || 'neutral'}>{STUDENT_STATUS[s.status] || s.status}</Badge>
                      </td>
                      <td>
                        <Badge tone={s.login_active ? 'green' : 'red'}>{s.login_active ? 'مفعّل' : 'موقوف'}</Badge>
                      </td>
                      {isAdmin && (
                        <td className="actions-cell">
                          <button type="button" className="btn btn-sm btn-ghost" onClick={() => showDetail(s)}>عرض</button>
                          <button type="button" className="btn btn-sm btn-ghost" onClick={() => openEdit(s)}>تعديل</button>
                          <button
                            type="button"
                            className="btn btn-sm btn-ghost"
                            disabled={busy}
                            onClick={() => { setTransfer(s); setTransferTo(''); setTransferReason(''); }}
                          >
                            نقل
                          </button>
                          <button type="button" className="btn btn-sm btn-ghost" disabled={busy} onClick={() => resetPassword(s)}>
                            كلمة المرور
                          </button>
                          <button type="button" className="btn btn-sm btn-ghost" disabled={busy} onClick={() => toggleActive(s)}>
                            {s.login_active ? 'إيقاف الحساب' : 'تفعيل الحساب'}
                          </button>
                          <button type="button" className="btn btn-sm btn-danger" disabled={busy} onClick={() => setConfirmDel(s)}>
                            حذف
                          </button>
                        </td>
                      )}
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
          size="lg"
          title={modal.mode === 'create' ? 'إضافة طالب جديد' : 'تعديل بيانات الطالب'}
          onClose={() => !busy && setModal(null)}
          footer={
            <>
              <button type="button" className="btn btn-ghost" disabled={busy} onClick={() => setModal(null)}>إلغاء</button>
              <button type="button" className="btn btn-primary" disabled={busy} onClick={saveStudent}>
                {busy ? 'جارٍ الحفظ...' : 'حفظ'}
              </button>
            </>
          }
        >
          {formError && <div className="alert alert-danger">{formError}</div>}
          <div className="form-grid">
            <Field label="اسم الطالب" required>
              <input value={modal.data.full_name} onChange={(e) => setF('full_name', e.target.value)} placeholder="الاسم الرباعي" />
            </Field>
            <Field label="رقم الطالب (اسم الدخول)" required hint="يُستخدم مع كلمة المرور لتسجيل الدخول">
              <input value={modal.data.student_number} onChange={(e) => setF('student_number', e.target.value)} />
            </Field>
            {modal.mode === 'create' && (
              <Field label="كلمة المرور" required hint="6 أحرف على الأقل">
                <input dir="ltr" value={modal.data.password} onChange={(e) => setF('password', e.target.value)} />
              </Field>
            )}
            <Field label="الصف الدراسي" required>
              <select value={modal.data.grade} onChange={(e) => setF('grade', Number(e.target.value))}>
                {GRADES.map((g) => (
                  <option key={g} value={g}>{GRADE_NAMES[g]}</option>
                ))}
              </select>
            </Field>
            <Field label="الفصل">
              <select value={modal.data.class_id || ''} onChange={(e) => setF('class_id', e.target.value)}>
                <option value="">بدون فصل</option>
                {modalClassOptions.map((c) => (
                  <option key={c.id} value={c.id}>{classLabel(c)}</option>
                ))}
              </select>
            </Field>
            {modal.mode === 'edit' && (
              <Field label="حالة الطالب">
                <select value={modal.data.status} onChange={(e) => setF('status', e.target.value)}>
                  {Object.entries(STUDENT_STATUS).map(([k, v]) => (
                    <option key={k} value={k}>{v}</option>
                  ))}
                </select>
              </Field>
            )}
            <Field label="اسم ولي الأمر">
              <input value={modal.data.guardian_name} onChange={(e) => setF('guardian_name', e.target.value)} />
            </Field>
            <Field label="صلة القرابة">
              <select value={modal.data.guardian_relation} onChange={(e) => setF('guardian_relation', e.target.value)}>
                <option value="">اختر</option>
                {RELATIONS.map((r) => (
                  <option key={r} value={r}>{r}</option>
                ))}
              </select>
            </Field>
            <Field label="هاتف ولي الأمر">
              <input dir="ltr" value={modal.data.guardian_phone} onChange={(e) => setF('guardian_phone', e.target.value)} />
            </Field>
            <Field label="تاريخ الميلاد">
              <input type="date" value={modal.data.birth_date} onChange={(e) => setF('birth_date', e.target.value)} />
            </Field>
            <Field label="العنوان" className="full">
              <input value={modal.data.address} onChange={(e) => setF('address', e.target.value)} />
            </Field>
            <Field label="ملاحظات" className="full">
              <textarea rows={2} value={modal.data.notes} onChange={(e) => setF('notes', e.target.value)} />
            </Field>
          </div>
        </Modal>
      )}

      {transfer && (
        <Modal
          open
          title="نقل الطالب بين الفصول"
          onClose={() => !busy && setTransfer(null)}
          footer={
            <>
              <button type="button" className="btn btn-ghost" disabled={busy} onClick={() => setTransfer(null)}>إلغاء</button>
              <button type="button" className="btn btn-primary" disabled={busy} onClick={doTransfer}>
                {busy ? 'جارٍ النقل...' : 'تأكيد النقل'}
              </button>
            </>
          }
        >
          <div className="alert alert-info">
            الطالب: <strong>{transfer.full_name}</strong> — الصف: <strong>{gradeName(transfer.grade)}</strong> — الفصل الحالي:{' '}
            <strong>{transfer.class ? `شعبة ${transfer.class.section}` : 'بدون فصل'}</strong>
          </div>
          {transferOptions.length === 0 ? (
            <div className="alert alert-warn">لا توجد فصول أخرى متاحة في نفس الصف الدراسي. أنشئ فصلاً جديداً أولاً من صفحة الفصول.</div>
          ) : (
            <div className="form-grid">
              <Field label="الفصل الجديد" required>
                <select value={transferTo} onChange={(e) => setTransferTo(e.target.value)}>
                  <option value="">اختر الفصل</option>
                  {transferOptions.map((c) => (
                    <option key={c.id} value={c.id}>{classLabel(c)}</option>
                  ))}
                </select>
              </Field>
              <Field label="سبب النقل" className="full">
                <textarea rows={2} value={transferReason} onChange={(e) => setTransferReason(e.target.value)} placeholder="اختياري" />
              </Field>
            </div>
          )}
        </Modal>
      )}

      {pwdInfo && (
        <Modal
          open
          size="sm"
          title={pwdInfo.title}
          onClose={() => setPwdInfo(null)}
          footer={<button type="button" className="btn btn-primary btn-block" onClick={() => setPwdInfo(null)}>تم</button>}
        >
          <p className="muted small">سلّم هذه البيانات للطالب. لا يمكن عرض كلمة المرور مرة أخرى بعد الإغلاق.</p>
          <div className="kv">
            <div className="kv-item"><span className="k">الاسم</span><span className="v">{pwdInfo.name}</span></div>
            <div className="kv-item"><span className="k">رقم الطالب</span><span className="v mono">{pwdInfo.number}</span></div>
            <div className="kv-item"><span className="k">كلمة المرور</span><span className="v mono">{pwdInfo.password}</span></div>
          </div>
          <div className="code-block" dir="ltr">{pwdInfo.number} / {pwdInfo.password}</div>
          <button type="button" className="btn btn-ghost btn-block" onClick={() => copyText(`${pwdInfo.number} / ${pwdInfo.password}`)}>
            نسخ البيانات
          </button>
        </Modal>
      )}

      {detail && (
        <Modal open size="lg" title={`ملف الطالب: ${detail.student.full_name}`} onClose={() => setDetail(null)}>
          {detail.loading ? (
            <Loading label="جارٍ تحميل الملف..." />
          ) : (
            <>
              <div className="kv">
                <div className="kv-item"><span className="k">رقم الطالب</span><span className="v mono">{detail.student.student_number}</span></div>
                <div className="kv-item"><span className="k">الصف</span><span className="v">{gradeName(detail.student.grade)}</span></div>
                <div className="kv-item"><span className="k">الفصل</span><span className="v">{detail.student.class ? classLabel(detail.student.class) : '—'}</span></div>
                <div className="kv-item"><span className="k">الحالة</span><span className="v">{STUDENT_STATUS[detail.student.status] || detail.student.status}</span></div>
                <div className="kv-item"><span className="k">ولي الأمر</span><span className="v">{detail.student.guardian_name || '—'}{detail.student.guardian_relation ? ` (${detail.student.guardian_relation})` : ''}</span></div>
                <div className="kv-item"><span className="k">هاتف ولي الأمر</span><span className="v" dir="ltr">{detail.student.guardian_phone || '—'}</span></div>
                <div className="kv-item"><span className="k">تاريخ الميلاد</span><span className="v">{detail.student.birth_date ? fmtDate(detail.student.birth_date) : '—'}</span></div>
                <div className="kv-item"><span className="k">تاريخ التسجيل</span><span className="v">{detail.student.created_at ? fmtDate(detail.student.created_at) : '—'}</span></div>
                <div className="kv-item"><span className="k">العنوان</span><span className="v">{detail.student.address || '—'}</span></div>
                <div className="kv-item"><span className="k">ملاحظات</span><span className="v">{detail.student.notes || '—'}</span></div>
              </div>
              <h3 className="section-title">سجل النقل بين الفصول</h3>
              {detail.transfers.length === 0 ? (
                <div className="empty"><div className="empty-icon">•</div><div>لا توجد عمليات نقل مسجلة لهذا الطالب.</div></div>
              ) : (
                <div className="table-wrap">
                  <table className="table">
                    <thead>
                      <tr>
                        <th>التاريخ</th>
                        <th>من فصل</th>
                        <th>إلى فصل</th>
                        <th>السبب</th>
                      </tr>
                    </thead>
                    <tbody>
                      {detail.transfers.map((t) => (
                        <tr key={t.id}>
                          <td>{fmtDateTime(t.created_at || t.transferred_at || t.date)}</td>
                          <td>{t.from_class ? classLabel(t.from_class) : (t.from_class_label || '—')}</td>
                          <td>{t.to_class ? classLabel(t.to_class) : (t.to_class_label || '—')}</td>
                          <td>{t.reason || '—'}</td>
                        </tr>
                      ))}
                    </tbody>
                  </table>
                </div>
              )}
            </>
          )}
        </Modal>
      )}

      <Confirm
        open={!!confirmDel}
        title="حذف الطالب"
        message={confirmDel ? `سيتم حذف الطالب «${confirmDel.full_name}» وحساب الدخول والدرجات والحضور المرتبطة به نهائياً. هل أنت متأكد؟` : ''}
        confirmText="حذف نهائي"
        tone="danger"
        busy={busy}
        onCancel={() => !busy && setConfirmDel(null)}
        onConfirm={doDelete}
      />
    </>
  );
}
