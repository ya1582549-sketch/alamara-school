import React, { useCallback, useEffect, useMemo, useState } from 'react';
import { api, useRealtime } from '../api.js';
import { useAuth } from '../auth.jsx';
import { Loading, Empty, ErrorBox, useToast, PageHeader, Badge, StatCard } from '../components/ui.jsx';
import { ATT_STATUS, GRADE_NAMES, GRADES, classLabel, fmtPercent, fmtDate, todayISO } from '../utils.js';

const TABS = {
  overview: 'نظرة عامة',
  attendance: 'تقرير الحضور',
};

export default function Reports() {
  const { user } = useAuth();
  const isAdmin = user.role === 'admin';
  const toast = useToast();
  const [tab, setTab] = useState(isAdmin ? 'overview' : 'attendance');

  // ---------- نظرة عامة (مدير) ----------
  const [ov, setOv] = useState(null);
  const [ovLoading, setOvLoading] = useState(isAdmin);
  const [ovError, setOvError] = useState(null);

  const loadOverview = useCallback(async () => {
    if (!isAdmin) return;
    try {
      const d = await api.get('/reports/overview');
      setOv(d);
      setOvError(null);
    } catch (e) {
      setOvError(e.message || 'تعذر تحميل التقرير');
    } finally {
      setOvLoading(false);
    }
  }, [isAdmin]);

  useEffect(() => {
    loadOverview();
  }, [loadOverview]);

  useRealtime(['students', 'teachers', 'classes', 'exams', 'attendance', 'assignments'], () => {
    if (isAdmin) loadOverview();
  });

  // ---------- تقرير الحضور ----------
  const [classes, setClasses] = useState([]);
  const [classId, setClassId] = useState('');
  const [from, setFrom] = useState('');
  const [to, setTo] = useState('');
  const [att, setAtt] = useState(null);
  const [attLoading, setAttLoading] = useState(true);
  const [attError, setAttError] = useState(null);

  useEffect(() => {
    let cancelled = false;
    (async () => {
      try {
        const cls = await api.get('/classes');
        if (!cancelled) setClasses(Array.isArray(cls) ? cls : []);
      } catch {
        /* يُعرض الخطأ عند تحميل التقرير */
      }
    })();
    return () => { cancelled = true; };
  }, []);

  const loadAtt = useCallback(async () => {
    setAttLoading(true);
    setAttError(null);
    try {
      const qs = new URLSearchParams();
      if (classId) qs.set('class_id', classId);
      if (from) qs.set('from', from);
      if (to) qs.set('to', to);
      const d = await api.get(`/reports/attendance${qs.toString() ? `?${qs.toString()}` : ''}`);
      setAtt(d);
    } catch (e) {
      setAttError(e.message || 'تعذر تحميل تقرير الحضور');
      setAtt(null);
    } finally {
      setAttLoading(false);
    }
  }, [classId, from, to]);

  useEffect(() => {
    loadAtt();
  }, [loadAtt]);

  useRealtime(['attendance', 'students'], () => {
    loadAtt();
    if (isAdmin) loadOverview();
  });

  const maxGradeStudents = useMemo(() => {
    if (!ov) return 1;
    return Math.max(1, ...(ov.grade_distribution || []).map((g) => g.students || 0));
  }, [ov]);

  const attSummary = att?.summary || { present: 0, absent: 0, late: 0, excused: 0, total: 0, rate: null };
  const totalAtt = attSummary.total || 0;

  return (
    <>
      <PageHeader
        title="التقارير والإحصائيات"
        subtitle={
          isAdmin
            ? 'تقارير شاملة عن المدرسة: أعداد الطلاب والمعلمين، أداء الفصول، ونسب الحضور.'
            : 'تقارير الحضور لفصولك مع نسب الحضور لكل طالب.'
        }
      />

      <div className="tabs" role="tablist">
        {Object.entries(TABS)
          .filter(([k]) => k !== 'overview' || isAdmin)
          .map(([k, label]) => (
            <button
              key={k}
              type="button"
              role="tab"
              aria-selected={tab === k}
              className={`tab ${tab === k ? 'active' : ''}`}
              onClick={() => setTab(k)}
            >
              {label}
            </button>
          ))}
      </div>

      {tab === 'overview' && isAdmin && (
        <>
          {ovLoading ? (
            <Loading label="جارٍ تحميل الإحصائيات..." />
          ) : ovError ? (
            <ErrorBox error={ovError} onRetry={loadOverview} />
          ) : ov ? (
            <>
              <div className="stats">
                <StatCard label="الطلاب المنتظمون" value={ov.totals.students} icon="students" tone="blue" to="/students" />
                <StatCard label="المعلمون" value={ov.totals.teachers} icon="teachers" tone="green" to="/teachers" />
                <StatCard label="الفصول" value={ov.totals.classes} icon="classes" tone="gold" to="/classes" />
                <StatCard label="الاختبارات" value={ov.totals.exams} icon="exams" tone="blue" to="/exams" />
                <StatCard label="الواجبات" value={ov.totals.assignments} icon="assignments" tone="gold" to="/assignments" />
                <StatCard
                  label="نسبة الحضور العامة"
                  value={ov.totals.attendance_rate === null ? '—' : fmtPercent(ov.totals.attendance_rate)}
                  icon="attendance"
                  tone="green"
                  hint={`${ov.totals.attendance_records} سجل حضور`}
                />
              </div>

              <div className="card">
                <div className="card-head">
                  <strong>توزيع الطلاب على الصفوف</strong>
                </div>
                <div className="card-body">
                  <div className="bars">
                    {(ov.grade_distribution || []).map((g) => (
                      <div className="bar-row" key={g.grade}>
                        <span className="bar-label">{GRADE_NAMES[g.grade]}</span>
                        <div className="bar-track">
                          <div className="bar-fill" style={{ width: `${Math.round(((g.students || 0) / maxGradeStudents) * 100)}%` }} />
                        </div>
                        <span className="bar-val">{g.students} طالب • {g.classes} فصل</span>
                      </div>
                    ))}
                  </div>
                </div>
              </div>

              <div className="card">
                <div className="card-head"><strong>أداء الفصول</strong></div>
                <div className="card-body flush">
                  {(ov.performance || []).length === 0 ? (
                    <Empty title="لا توجد فصول" text="أنشئ الفصول والطلاب والاختبارات لعرض الأداء." />
                  ) : (
                    <div className="table-wrap">
                      <table className="table">
                        <thead>
                          <tr>
                            <th>الفصل</th>
                            <th>عدد الطلاب</th>
                            <th>عدد الدرجات</th>
                            <th>المتوسط العام</th>
                          </tr>
                        </thead>
                        <tbody>
                          {ov.performance.map((p) => (
                            <tr key={p.id}>
                              <td>{classLabel(p)}</td>
                              <td>{p.students_count}</td>
                              <td>{p.scores_count}</td>
                              <td>
                                <Badge tone={p.average === null ? 'neutral' : p.average >= 80 ? 'green' : p.average >= 50 ? 'amber' : 'red'}>
                                  {p.average === null ? '—' : fmtPercent(p.average)}
                                </Badge>
                              </td>
                            </tr>
                          ))}
                        </tbody>
                      </table>
                    </div>
                  )}
                </div>
              </div>

              <div className="card">
                <div className="card-head"><strong>أحدث الاختبارات ونتائجها</strong></div>
                <div className="card-body flush">
                  {(ov.latest_exams || []).length === 0 ? (
                    <Empty title="لا توجد اختبارات" text="أضف اختبارات وسجّل الدرجات." />
                  ) : (
                    <div className="table-wrap">
                      <table className="table">
                        <thead>
                          <tr>
                            <th>الاختبار</th>
                            <th>المادة</th>
                            <th>الفصل</th>
                            <th>عدد الدرجات</th>
                            <th>المتوسط</th>
                          </tr>
                        </thead>
                        <tbody>
                          {ov.latest_exams.map((e) => (
                            <tr key={e.id}>
                              <td>{e.title}</td>
                              <td>{e.subject}</td>
                              <td>{e.class_label || '—'}</td>
                              <td>{e.count}</td>
                              <td>{e.average === null ? '—' : fmtPercent(e.average)}</td>
                            </tr>
                          ))}
                        </tbody>
                      </table>
                    </div>
                  )}
                </div>
              </div>
            </>
          ) : null}
        </>
      )}

      {tab === 'attendance' && (
        <>
          <div className="card">
            <div className="card-head">
              <div className="filters">
                <select value={classId} onChange={(e) => setClassId(e.target.value)} aria-label="الفصل">
                  <option value="">كل الفصول المتاحة</option>
                  {classes.map((c) => (
                    <option key={c.id} value={c.id}>{classLabel(c)}</option>
                  ))}
                </select>
                <label className="inline-date">
                  <span>من</span>
                  <input type="date" value={from} max={to || todayISO()} onChange={(e) => setFrom(e.target.value)} />
                </label>
                <label className="inline-date">
                  <span>إلى</span>
                  <input type="date" value={to} min={from || undefined} max={todayISO()} onChange={(e) => setTo(e.target.value)} />
                </label>
              </div>
              <button type="button" className="btn btn-sm btn-ghost" disabled={attLoading} onClick={loadAtt}>
                تحديث
              </button>
            </div>
            <div className="card-body">
              {attError ? (
                <ErrorBox error={attError} onRetry={loadAtt} />
              ) : attLoading ? (
                <Loading label="جارٍ تجميع تقرير الحضور..." />
              ) : (
                <>
                  <div className="stats">
                    <StatCard label="إجمالي السجلات" value={attSummary.total} icon="attendance" tone="blue" />
                    <StatCard label={ATT_STATUS.present} value={attSummary.present} tone="green" />
                    <StatCard label={ATT_STATUS.absent} value={attSummary.absent} tone="red" />
                    <StatCard label={ATT_STATUS.late} value={attSummary.late} tone="amber" />
                    <StatCard label={ATT_STATUS.excused} value={attSummary.excused} tone="blue" />
                    <StatCard
                      label="نسبة الحضور"
                      value={attSummary.rate === null ? '—' : fmtPercent(attSummary.rate)}
                      tone="green"
                    />
                  </div>
                  {totalAtt > 0 && (
                    <div className="bars">
                      {['present', 'late', 'excused', 'absent'].map((k) => (
                        <div className="bar-row" key={k}>
                          <span className="bar-label">{ATT_STATUS[k]}</span>
                          <div className="bar-track">
                            <div className={`bar-fill bar-${k}`} style={{ width: `${Math.round(((attSummary[k] || 0) / totalAtt) * 100)}%` }} />
                          </div>
                          <span className="bar-val">{attSummary[k] || 0}</span>
                        </div>
                      ))}
                    </div>
                  )}
                </>
              )}
            </div>
          </div>

          {att && (
            <div className="card">
              <div className="card-head">
                <strong>تفصيل الحضور حسب الطالب</strong>
                <span className="muted small">
                  {fmtDate(att.from)} — {fmtDate(att.to)}
                </span>
              </div>
              <div className="card-body flush">
                {(att.students || []).length === 0 ? (
                  <Empty title="لا توجد سجلات حضور" text="لم يُسجَّل أي حضور ضمن النطاق المحدد." />
                ) : (
                  <div className="table-wrap">
                    <table className="table">
                      <thead>
                        <tr>
                          <th>الطالب</th>
                          <th>الفصل</th>
                          <th>{ATT_STATUS.present}</th>
                          <th>{ATT_STATUS.absent}</th>
                          <th>{ATT_STATUS.late}</th>
                          <th>{ATT_STATUS.excused}</th>
                          <th>الإجمالي</th>
                          <th>النسبة</th>
                        </tr>
                      </thead>
                      <tbody>
                        {att.students.map((s) => (
                          <tr key={s.student_id}>
                            <td>
                              <div className="cell-main">{s.full_name}</div>
                              <div className="cell-sub">{s.student_number}</div>
                            </td>
                            <td>{s.class_label || '—'}</td>
                            <td>{s.present}</td>
                            <td>{s.absent}</td>
                            <td>{s.late}</td>
                            <td>{s.excused}</td>
                            <td>{s.total}</td>
                            <td>
                              <Badge tone={s.rate === null ? 'neutral' : s.rate >= 90 ? 'green' : s.rate >= 75 ? 'amber' : 'red'}>
                                {s.rate === null ? '—' : fmtPercent(s.rate)}
                              </Badge>
                            </td>
                          </tr>
                        ))}
                      </tbody>
                    </table>
                  </div>
                )}
              </div>
            </div>
          )}
        </>
      )}
    </>
  );
}
