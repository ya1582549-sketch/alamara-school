import React, { useCallback, useEffect, useMemo, useState } from 'react';
import { api, useRealtime } from '../api.js';
import { useAuth } from '../auth.jsx';
import { Loading, Empty, ErrorBox, Modal, Field, Confirm, useToast, PageHeader, Badge } from '../components/ui.jsx';
import { AUDIENCE, classLabel, fmtDateTime } from '../utils.js';

const EMPTY = { title: '', body: '', audience: 'all', class_id: '', pinned: false };

export default function Announcements() {
  const { user } = useAuth();
  const isAdmin = user.role === 'admin';
  const isTeacher = user.role === 'teacher';
  const toast = useToast();

  const [rows, setRows] = useState([]);
  const [classes, setClasses] = useState([]);
  const [loading, setLoading] = useState(true);
  const [error, setError] = useState(null);
  const [aud, setAud] = useState('');
  const [q, setQ] = useState('');

  const [modal, setModal] = useState(null);
  const [formError, setFormError] = useState('');
  const [busy, setBusy] = useState(false);
  const [confirmDel, setConfirmDel] = useState(null);

  const load = useCallback(async () => {
    try {
      const reqs = [api.get('/announcements')];
      if (!user || user.role !== 'student') reqs.push(api.get('/classes'));
      const [list, cls] = await Promise.all(reqs);
      setRows(Array.isArray(list) ? list : []);
      setClasses(Array.isArray(cls) ? cls : []);
      setError(null);
    } catch (e) {
      setError(e.message || 'تعذر تحميل الإعلانات');
    } finally {
      setLoading(false);
    }
  }, [user]);

  useEffect(() => {
    load();
  }, [load]);

  useRealtime(['announcements'], load);

  const filtered = useMemo(() => {
    const term = q.trim().toLowerCase();
    return rows.filter((a) => {
      if (aud && a.audience !== aud) return false;
      if (!term) return true;
      return [a.title, a.body, a.author_name].some((v) => String(v || '').toLowerCase().includes(term));
    });
  }, [rows, aud, q]);

  const openCreate = () => {
    setFormError('');
    setModal({
      mode: 'create',
      data: {
        ...EMPTY,
        audience: isTeacher ? 'class' : 'all',
        class_id: isTeacher && classes.length ? classes[0].id : '',
      },
    });
  };

  const openEdit = (a) => {
    setFormError('');
    setModal({
      mode: 'edit',
      id: a.id,
      data: {
        title: a.title || '',
        body: a.body || '',
        audience: a.audience || 'all',
        class_id: a.class_id || '',
        pinned: Boolean(a.pinned),
      },
    });
  };

  const setF = (k, v) => setModal((m) => ({ ...m, data: { ...m.data, [k]: v } }));

  const save = async () => {
    const d = modal.data;
    setFormError('');
    if (!d.title.trim()) return setFormError('عنوان الإعلان مطلوب');
    if (!d.body.trim()) return setFormError('نص الإعلان مطلوب');
    if (d.audience === 'class' && !d.class_id) return setFormError('اختر الفصل المستهدف بالإعلان');
    setBusy(true);
    try {
      const payload = {
        title: d.title.trim(),
        body: d.body.trim(),
        audience: isTeacher ? 'class' : d.audience,
        class_id: (isTeacher || d.audience === 'class') ? d.class_id : null,
      };
      if (modal.mode === 'create') {
        if (isAdmin) payload.pinned = Boolean(d.pinned);
        await api.post('/announcements', payload);
        toast.success('تم نشر الإعلان');
      } else {
        if (isAdmin) payload.pinned = Boolean(d.pinned);
        await api.patch(`/announcements/${modal.id}`, payload);
        toast.success('تم تحديث الإعلان');
      }
      setModal(null);
      load();
    } catch (e) {
      setFormError(e.message || 'تعذر حفظ الإعلان');
    } finally {
      setBusy(false);
    }
  };

  const doDelete = async () => {
    setBusy(true);
    try {
      await api.del(`/announcements/${confirmDel.id}`);
      toast.success('تم حذف الإعلان');
      setConfirmDel(null);
      load();
    } catch (e) {
      toast.error(e.message || 'تعذر حذف الإعلان');
    } finally {
      setBusy(false);
    }
  };

  if (loading) return <Loading />;
  if (error) return <ErrorBox error={error} onRetry={load} />;

  const canCreate = isAdmin || (isTeacher && classes.length > 0);
  const audOptions = isAdmin ? Object.entries(AUDIENCE) : [['class', AUDIENCE.class]];

  return (
    <>
      <PageHeader
        title="الإعلانات المدرسية"
        subtitle={
          isAdmin
            ? 'نشر إعلانات لجميع أفراد المدرسة أو للطلاب أو المعلمين أو لفصل محدد، مع إمكانية التثبيت.'
            : isTeacher
              ? 'نشر إعلانات لطلاب فصولك ومتابعة إعلانات المدرسة.'
              : 'إعلانات المدرسة الموجهة للطلاب وفصلك.'
        }
        actions={
          canCreate ? (
            <button type="button" className="btn btn-primary" onClick={openCreate}>+ إعلان جديد</button>
          ) : null
        }
      />

      {isTeacher && classes.length === 0 ? (
        <div className="alert alert-warn">لا توجد فصول مسندة إليك، لذا يمكنك الاطلاع على الإعلانات فقط.</div>
      ) : null}

      <div className="card">
        <div className="card-head">
          <div className="filters">
            <div className="search-field">
              <input value={q} onChange={(e) => setQ(e.target.value)} placeholder="بحث في الإعلانات..." aria-label="بحث" />
            </div>
            <select value={aud} onChange={(e) => setAud(e.target.value)} aria-label="الجهة المستهدفة">
              <option value="">كل الجهات</option>
              {Object.entries(AUDIENCE).map(([k, v]) => (
                <option key={k} value={k}>{v}</option>
              ))}
            </select>
          </div>
          <span className="badge badge-neutral">العدد: {filtered.length}</span>
        </div>
        <div className="card-body">
          {filtered.length === 0 ? (
            <Empty title="لا توجد إعلانات" text="لم يُنشر أي إعلان حتى الآن." />
          ) : (
            <div className="stack">
              {filtered.map((a) => (
                <article key={a.id} className="notice-card">
                  <div className="notice-head">
                    <div>
                      <strong className="notice-title">{a.title}</strong>
                      {a.pinned && <Badge tone="gold">مثبت</Badge>}
                    </div>
                    <Badge tone="blue">{AUDIENCE[a.audience] || a.audience}</Badge>
                  </div>
                  <p className="notice-body">{a.body}</p>
                  <div className="notice-meta">
                    <span>الناشر: {a.author_name}</span>
                    <span>{fmtDateTime(a.created_at)}</span>
                    {a.audience === 'class' && a.class ? <span>{classLabel(a.class)}</span> : null}
                    {a.can_manage && (
                      <span className="notice-actions">
                        <button type="button" className="btn btn-sm btn-ghost" onClick={() => openEdit(a)}>تعديل</button>
                        <button type="button" className="btn btn-sm btn-danger" disabled={busy} onClick={() => setConfirmDel(a)}>حذف</button>
                      </span>
                    )}
                  </div>
                </article>
              ))}
            </div>
          )}
        </div>
      </div>

      {modal && (
        <Modal
          open
          title={modal.mode === 'create' ? 'إعلان جديد' : 'تعديل الإعلان'}
          onClose={() => !busy && setModal(null)}
          footer={
            <>
              <button type="button" className="btn btn-ghost" disabled={busy} onClick={() => setModal(null)}>إلغاء</button>
              <button type="button" className="btn btn-primary" disabled={busy} onClick={save}>
                {busy ? 'جارٍ الحفظ...' : modal.mode === 'create' ? 'نشر' : 'حفظ'}
              </button>
            </>
          }
        >
          {formError && <div className="alert alert-danger">{formError}</div>}
          <div className="form-grid">
            <Field label="عنوان الإعلان" required className="full">
              <input value={modal.data.title} onChange={(e) => setF('title', e.target.value)} />
            </Field>
            <Field label="الجهة المستهدفة" required>
              <select value={modal.data.audience} onChange={(e) => setF('audience', e.target.value)} disabled={isTeacher}>
                {audOptions.map(([k, v]) => (
                  <option key={k} value={k}>{v}</option>
                ))}
              </select>
            </Field>
            {(isTeacher || modal.data.audience === 'class') && (
              <Field label="الفصل المستهدف" required>
                <select value={modal.data.class_id} onChange={(e) => setF('class_id', e.target.value)}>
                  <option value="">اختر الفصل</option>
                  {classes.map((c) => (
                    <option key={c.id} value={c.id}>{classLabel(c)}</option>
                  ))}
                </select>
              </Field>
            )}
            <Field label="نص الإعلان" required className="full">
              <textarea rows={6} value={modal.data.body} onChange={(e) => setF('body', e.target.value)} />
            </Field>
            {isAdmin && (
              <Field label="التثبيت" className="full">
                <label className="checkbox-row">
                  <input type="checkbox" checked={modal.data.pinned} onChange={(e) => setF('pinned', e.target.checked)} />
                  <span>تثبيت الإعلان في أعلى القائمة</span>
                </label>
              </Field>
            )}
          </div>
        </Modal>
      )}

      <Confirm
        open={!!confirmDel}
        title="حذف الإعلان"
        message={confirmDel ? `سيتم حذف إعلان «${confirmDel.title}» نهائياً. هل أنت متأكد؟` : ''}
        confirmText="حذف نهائي"
        tone="danger"
        busy={busy}
        onCancel={() => !busy && setConfirmDel(null)}
        onConfirm={doDelete}
      />
    </>
  );
}
