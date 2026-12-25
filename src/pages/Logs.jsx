import React, { useCallback, useEffect, useState } from 'react';
import { api, useRealtime } from '../api.js';
import { Loading, Empty, ErrorBox, Field, PageHeader, useToast } from '../components/ui.jsx';
import Icon from '../components/icons.jsx';
import { activityLabel, fmtDateTime, ROLE_LABELS } from '../utils.js';

const ACTIONS = [
  'auth.login', 'setup.init', 'password.changed',
  'student.created', 'student.updated', 'student.deleted', 'student.password_reset', 'student.number_changed', 'student.transferred',
  'teacher.created', 'teacher.updated', 'teacher.deleted', 'teacher.password_reset', 'teaching.assigned', 'teaching.unassigned',
  'class.created', 'class.updated', 'class.deleted',
  'exam.created', 'exam.updated', 'exam.deleted', 'scores.saved',
  'assignment.created', 'assignment.updated', 'assignment.deleted', 'assignment.submitted',
  'attendance.saved',
  'announcement.created', 'announcement.updated', 'announcement.deleted',
];

export default function Logs() {
  const toast = useToast();
  const [rows, setRows] = useState(null);
  const [error, setError] = useState('');
  const [action, setAction] = useState('');
  const [role, setRole] = useState('');
  const [q, setQ] = useState('');
  const [limit, setLimit] = useState(100);
  const [openId, setOpenId] = useState(null);

  const load = useCallback(async () => {
    try {
      const params = new URLSearchParams();
      params.set('limit', String(limit));
      if (action) params.set('action', action);
      if (role) params.set('actor_role', role);
      if (q.trim()) params.set('q', q.trim());
      const data = await api.get(`/logs?${params.toString()}`);
      setRows(data || []);
      setError('');
    } catch (e) {
      setError(e.message || 'تعذر جلب سجل التعديلات');
    }
  }, [action, role, q, limit]);

  useEffect(() => {
    const t = setTimeout(load, 300);
    return () => clearTimeout(t);
  }, [load]);

  useRealtime(['logs'], load, 800);

  const copyDetails = async (log) => {
    try {
      await navigator.clipboard.writeText(JSON.stringify(log.details || {}, null, 2));
      toast.success('تم نسخ التفاصيل');
    } catch {
      toast.error('تعذر النسخ من المتصفح');
    }
  };

  if (error) return <ErrorBox error={error} onRetry={load} />;

  return (
    <>
      <PageHeader
        title="سجل التعديلات"
        subtitle="سجل كامل لجميع العمليات الحساسة: من قام بها، ومتى، وما الذي تغير."
        actions={
          <button className="btn btn-ghost" onClick={load}>
            <Icon name="check" size={16} /> تحديث
          </button>
        }
      />

      <div className="card" style={{ marginBottom: 16 }}>
        <div className="card-body">
          <div className="form-grid">
            <Field label="نوع العملية">
              <select value={action} onChange={(e) => setAction(e.target.value)}>
                <option value="">جميع العمليات</option>
                {ACTIONS.map((a) => (
                  <option key={a} value={a}>{activityLabel(a)}</option>
                ))}
              </select>
            </Field>
            <Field label="دور المنفذ">
              <select value={role} onChange={(e) => setRole(e.target.value)}>
                <option value="">الجميع</option>
                <option value="admin">مدير</option>
                <option value="teacher">معلم</option>
                <option value="student">طالب</option>
              </select>
            </Field>
            <Field label="بحث">
              <input value={q} onChange={(e) => setQ(e.target.value)} placeholder="اسم، ملخص، أو نوع العملية" />
            </Field>
            <Field label="عدد السجلات">
              <select value={limit} onChange={(e) => setLimit(Number(e.target.value))}>
                <option value={50}>50</option>
                <option value={100}>100</option>
                <option value={200}>200</option>
                <option value={500}>500</option>
              </select>
            </Field>
          </div>
        </div>
      </div>

      <div className="card">
        <div className="card-head">
          <h2><Icon name="clock" size={18} /> السجل</h2>
          <span className="sub">{rows ? `${rows.length} عملية` : ''}</span>
        </div>
        <div className="card-body flush">
          {!rows ? (
            <Loading />
          ) : rows.length === 0 ? (
            <Empty title="لا توجد عمليات مطابقة" text="جرّب تغيير عوامل التصفية." icon="logs" />
          ) : (
            <div className="table-wrap">
              <table>
                <thead>
                  <tr>
                    <th>الوقت</th>
                    <th>المنفذ</th>
                    <th>العملية</th>
                    <th>التفاصيل</th>
                  </tr>
                </thead>
                <tbody>
                  {rows.map((log) => (
                    <React.Fragment key={log.id}>
                      <tr>
                        <td style={{ whiteSpace: 'nowrap' }}>{fmtDateTime(log.created_at)}</td>
                        <td>
                          <div className="cell-main">{log.actor_name || 'النظام'}</div>
                          <div className="cell-sub">{ROLE_LABELS[log.actor_role] || log.actor_role || ''}</div>
                        </td>
                        <td>
                          <span className="badge badge-blue">{activityLabel(log.action)}</span>
                        </td>
                        <td>
                          <div>{log.summary || '—'}</div>
                          {log.details && Object.keys(log.details).length > 0 && (
                            <button className="btn btn-link btn-sm" onClick={() => setOpenId(openId === log.id ? null : log.id)}>
                              {openId === log.id ? 'إخفاء البيانات' : 'عرض البيانات'}
                            </button>
                          )}
                          {openId === log.id && log.details && (
                            <div style={{ marginTop: 8 }}>
                              <pre className="code-block" dir="ltr" style={{ whiteSpace: 'pre-wrap', textAlign: 'left' }}>
                                {JSON.stringify(log.details, null, 2)}
                              </pre>
                              <button className="btn btn-ghost btn-sm" onClick={() => copyDetails(log)}>نسخ</button>
                            </div>
                          )}
                        </td>
                      </tr>
                    </React.Fragment>
                  ))}
                </tbody>
              </table>
            </div>
          )}
        </div>
      </div>
    </>
  );
}
