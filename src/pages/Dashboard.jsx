import React, { useCallback, useEffect, useState } from 'react';
import { Link } from 'react-router-dom';
import { useAuth } from '../auth.jsx';
import { api, useLiveEvent } from '../api.js';
import { Loading, Empty, ErrorBox, StatCard } from '../components/ui.jsx';
import Icon from '../components/icons.jsx';
import { GRADE_NAMES, classLabel, fmtNumber, fmtPercent } from '../utils.js';

function AdminDashboard({ data }) {
  const t = data.totals;
  const att = data.attendance_summary;
  return (
    <>
      <div className="stats">
        <StatCard label="الطلاب المسجلون" value={fmtNumber(t.students)} icon="students" to="/students" />
        <StatCard label="المعلمون" value={fmtNumber(t.teachers)} icon="teachers" to="/teachers" />
        <StatCard label="الفصول" value={fmtNumber(t.classes)} icon="classes" to="/classes" />
        <StatCard label="نسبة الحضور" value={fmtPercent(t.attendance_rate)} icon="attendance" to="/reports" />
      </div>
      <div className="two-col">
        <div className="card">
          <div className="card-head">
            <h2><Icon name="chart" size={18} /> توزيع الطلاب على الصفوف</h2>
            <span className="sub">من الأول الابتدائي إلى الثالث المتوسط</span>
          </div>
          <div className="card-body">
            <div className="bar-list">
              {data.grade_distribution.map((g) => {
                const max = Math.max(...data.grade_distribution.map((x) => x.students), 1);
                return (
                  <div className="bar-row" key={g.grade}>
                    <span className="bar-label">{GRADE_NAMES[g.grade]}</span>
                    <div className="bar-track">
                      <div className="bar-fill" style={{ width: `${Math.round((g.students / max) * 100)}%` }} />
                    </div>
                    <span className="bar-val">{g.students} طالب</span>
                  </div>
                );
              })}
            </div>
          </div>
        </div>
        <div className="card">
          <div className="card-head">
            <h2><Icon name="attendance" size={18} /> ملخص الحضور</h2>
          </div>
          <div className="card-body">
            <div className="kv">
              <div className="kv-item"><span className="badge badge-green">حاضر</span><strong>{fmtNumber(att.present)}</strong></div>
              <div className="kv-item"><span className="badge badge-blue">متأخر</span><strong>{fmtNumber(att.late)}</strong></div>
              <div className="kv-item"><span className="badge badge-red">غائب</span><strong>{fmtNumber(att.absent)}</strong></div>
              <div className="kv-item"><span className="badge badge-gray">إذن</span><strong>{fmtNumber(att.excused)}</strong></div>
            </div>
            <p className="muted" style={{ marginTop: 14, fontSize: 13 }}>
              إجمالي سجلات الحضور: {fmtNumber(t.attendance_records)} — نسبة الحضور {fmtPercent(t.attendance_rate)}
            </p>
          </div>
        </div>
      </div>
      <div className="two-col" style={{ marginTop: 16 }}>
        <div className="card">
          <div className="card-head">
            <h2><Icon name="classes" size={18} /> أداء الفصول</h2>
            <Link to="/reports" className="btn btn-ghost btn-sm">التفاصيل</Link>
          </div>
          <div className="card-body flush">
            {data.performance.length === 0 ? (
              <Empty title="لا توجد فصول بعد" text="أضف الصفوف والفصول للبدء." />
            ) : (
              <div className="table-wrap">
                <table>
                  <thead>
                    <tr><th>الفصل</th><th>الطلاب</th><th>المتوسط العام</th></tr>
                  </thead>
                  <tbody>
                    {data.performance.slice(0, 8).map((c) => (
                      <tr key={c.id}>
                        <td>{classLabel(c)}</td>
                        <td>{c.students_count}</td>
                        <td>{c.average === null ? <span className="muted">لا توجد درجات</span> : `${c.average}%`}</td>
                      </tr>
                    ))}
                  </tbody>
                </table>
              </div>
            )}
          </div>
        </div>
        <div className="card">
          <div className="card-head">
            <h2><Icon name="exams" size={18} /> أحدث الاختبارات</h2>
            <Link to="/exams" className="btn btn-ghost btn-sm">عرض الكل</Link>
          </div>
          <div className="card-body flush">
            {data.latest_exams.length === 0 ? (
              <Empty title="لا توجد اختبارات بعد" text="أضف اختباراً من صفحة الاختبارات والدرجات." />
            ) : (
              <div className="table-wrap">
                <table>
                  <thead>
                    <tr><th>الاختبار</th><th>المادة</th><th>الفصل</th><th>المتوسط</th></tr>
                  </thead>
                  <tbody>
                    {data.latest_exams.map((e) => (
                      <tr key={e.id}>
                        <td>{e.title}</td>
                        <td>{e.subject}</td>
                        <td>{e.class_label ? classLabelFromText(e.class_label) : '-'}</td>
                        <td>{e.average === null ? <span className="muted">لم ترصد</span> : `${e.average}%`}</td>
                      </tr>
                    ))}
                  </tbody>
                </table>
              </div>
            )}
          </div>
        </div>
      </div>
    </>
  );
}

function classLabelFromText(v) {
  return String(v);
}

function TeacherDashboard({ data }) {
  const t = data.totals;
  return (
    <>
      <div className="stats">
        <StatCard label="فصولي" value={t.classes} icon="classes" to="/classes" />
        <StatCard label="طلاب فصولي" value={t.students} icon="students" to="/students" />
        <StatCard label="الاختبارات" value={t.exams} icon="exams" to="/exams" />
        <StatCard label="اختبارات بانتظار الرصد" value={t.exams_pending_scores} icon="clock" to="/exams" />
      </div>
      <div className="two-col">
        <div className="card">
          <div className="card-head">
            <h2><Icon name="classes" size={18} /> فصولي</h2>
          </div>
          <div className="card-body flush">
            {data.classes.length === 0 ? (
              <Empty title="لم تُسند إليك فصول بعد" text="تواصل مع إدارة المدرسة لإسناد الفصول والمواد الدراسية." />
            ) : (
              <div className="table-wrap">
                <table>
                  <thead><tr><th>الفصل</th><th>عدد الطلاب</th><th>الصلة</th></tr></thead>
                  <tbody>
                    {data.classes.map((c) => (
                      <tr key={c.id}>
                        <td>{classLabel(c)}</td>
                        <td>{c.students_count}</td>
                        <td>{c.is_homeroom ? <span className="badge badge-green">مربّي الفصل</span> : <span className="badge badge-gray">مدرّس</span>}</td>
                      </tr>
                    ))}
                  </tbody>
                </table>
              </div>
            )}
          </div>
        </div>
        <div className="card">
          <div className="card-head">
            <h2><Icon name="assignments" size={18} /> أحدث الواجبات</h2>
            <Link to="/assignments" className="btn btn-ghost btn-sm">عرض الكل</Link>
          </div>
          <div className="card-body flush">
            {data.assignments.length === 0 ? (
              <Empty title="لا توجد واجبات" text="أضف واجباً جديداً لفصولك." />
            ) : (
              <div className="table-wrap">
                <table>
                  <thead><tr><th>الواجب</th><th>المادة</th><th>الفصل</th></tr></thead>
                  <tbody>
                    {data.assignments.map((a) => (
                      <tr key={a.id}>
                        <td>{a.title}</td>
                        <td>{a.subject}</td>
                        <td>{a.class_label}</td>
                      </tr>
                    ))}
                  </tbody>
                </table>
              </div>
            )}
          </div>
        </div>
      </div>
    </>
  );
}

function StudentDashboard({ data, extra }) {
  const s = data.student;
  const r = extra.results;
  const a = extra.attendance;
  return (
    <>
      <div className="principal-card" style={{ background: 'var(--green-50)', border: '1px solid var(--green-100)', color: 'var(--green-900)', marginBottom: 16, padding: '14px 18px', borderRadius: 14 }}>
        <span className="avatar"><Icon name="students" size={20} /></span>
        <span>
          <span className="pc-label" style={{ color: 'var(--muted)' }}>مرحباً بك</span>
          <span className="pc-name">{s.full_name}</span>
        </span>
      </div>
      <div className="stats">
        <StatCard label="المتوسط العام" value={r?.average === null || r?.average === undefined ? '—' : `${r.average}%`} icon="chart" to="/results" />
        <StatCard label="عدد الاختبارات" value={r?.exams_count ?? 0} icon="exams" to="/results" />
        <StatCard label="نسبة الحضور" value={fmtPercent(a?.summary?.rate)} icon="attendance" to="/attendance" />
        <StatCard label="الغياب" value={a?.summary?.absent ?? 0} icon="clock" to="/attendance" />
      </div>
      <div className="card">
        <div className="card-head">
          <h2><Icon name="announcements" size={18} /> أحدث الإعلانات</h2>
          <Link to="/announcements" className="btn btn-ghost btn-sm">عرض الكل</Link>
        </div>
        <div className="card-body">
          {extra.announcements.length === 0 ? (
            <Empty title="لا توجد إعلانات" text="ستظهر هنا إعلانات المدرسة الموجهة لطلاب الصف." />
          ) : (
            extra.announcements.slice(0, 3).map((n) => (
              <div className="announcement" key={n.id}>
                <div className="announcement-head">
                  <span className="announcement-title">{n.title}</span>
                  <span className="announcement-meta">{new Date(n.created_at).toLocaleDateString('ar-EG')}</span>
                </div>
                <div className="announcement-body">{n.body}</div>
              </div>
            ))
          )}
        </div>
      </div>
    </>
  );
}

export default function Dashboard() {
  const { user } = useAuth();
  const [data, setData] = useState(null);
  const [extra, setExtra] = useState({});
  const [error, setError] = useState('');

  const load = useCallback(async () => {
    try {
      const d = await api.get('/reports/dashboard');
      setData(d);
      if (d.role === 'student') {
        const [results, attendance, announcements] = await Promise.all([
          api.get('/results/me'),
          api.get('/attendance/me'),
          api.get('/announcements'),
        ]);
        setExtra({ results, attendance, announcements });
      }
      setError('');
    } catch (e) {
      setError(e.message || 'تعذر تحميل لوحة التحكم');
    }
  }, []);

  useEffect(() => {
    load();
  }, [load, user?.id]);

  useLiveEvent(['students', 'classes', 'exams', 'scores', 'attendance', 'assignments', 'announcements', 'teachers', 'users'], load);

  if (error) return <ErrorBox error={error} onRetry={load} />;
  if (!data) return <Loading />;

  return (
    <>
      <div className="page-header">
        <div>
          <h1>لوحة التحكم</h1>
          <p>
            {data.role === 'admin'
              ? 'نظرة شاملة على المدرسة: الطلاب والمعلمون والفصول والحضور.'
              : data.role === 'teacher'
              ? 'ملخص فصولك واختباراتك وواجباتك.'
              : 'ملخص دراستك ونتائجك وحضورك.'}
          </p>
        </div>
        {data.role === 'admin' && (
          <div className="page-actions">
            <Link to="/students" className="btn btn-primary"><Icon name="plus" size={17} /> إدارة الطلاب</Link>
          </div>
        )}
      </div>
      {data.role === 'admin' && <AdminDashboard data={data} />}
      {data.role === 'teacher' && <TeacherDashboard data={data} />}
      {data.role === 'student' && <StudentDashboard data={data} extra={extra} />}
    </>
  );
}
