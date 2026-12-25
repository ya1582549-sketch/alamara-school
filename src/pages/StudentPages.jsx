import React, { useCallback, useEffect, useState } from 'react';
import { api, useRealtime } from '../api.js';
import { Loading, Empty, ErrorBox, PageHeader, Badge, StatCard } from '../components/ui.jsx';
import { ATT_STATUS, ATT_TONE, EXAM_TYPES, fmtDate, fmtPercent, shortNumber } from '../utils.js';

function toneForPct(p) {
  if (p === null || p === undefined) return 'neutral';
  if (p >= 80) return 'green';
  if (p >= 50) return 'amber';
  return 'red';
}

export function MyResults() {
  const [data, setData] = useState(null);
  const [loading, setLoading] = useState(true);
  const [error, setError] = useState(null);

  const load = useCallback(async () => {
    try {
      const d = await api.get('/results/me');
      setData(d);
      setError(null);
    } catch (e) {
      setError(e.message || 'تعذر تحميل النتائج');
    } finally {
      setLoading(false);
    }
  }, []);

  useEffect(() => {
    load();
  }, [load]);

  useRealtime(['exams', 'scores', 'assignments'], load);

  if (loading) return <Loading label="جارٍ تحميل النتائج..." />;
  if (error) return <ErrorBox error={error} onRetry={load} />;

  const exams = data?.exams || [];
  const summary = data?.summary || { total: 0, entered: 0, pending: 0, average: null };

  return (
    <>
      <PageHeader title="نتائجي" subtitle="درجات الاختبارات المنشورة لفصلك الدراسي." />

      <div className="stats">
        <StatCard label="عدد الاختبارات المنشورة" value={summary.total} icon="exams" tone="blue" />
        <StatCard label="الدرجات المعلنة" value={summary.entered} tone="green" />
        <StatCard label="بانتظار الرصد" value={summary.pending} tone="gold" />
        <StatCard label="المتوسط العام" value={summary.average === null ? '—' : fmtPercent(summary.average)} tone="blue" />
      </div>

      <div className="card">
        <div className="card-head">
          <strong>سجل الدرجات</strong>
        </div>
        <div className="card-body flush">
          {exams.length === 0 ? (
            <Empty title="لا توجد نتائج منشورة" text="ستظهر هنا نتائج الاختبارات فور نشرها من قبل معلميك." />
          ) : (
            <div className="table-wrap">
              <table className="table">
                <thead>
                  <tr>
                    <th>الاختبار</th>
                    <th>المادة</th>
                    <th>النوع</th>
                    <th>التاريخ</th>
                    <th>درجتي</th>
                    <th>من</th>
                    <th>النسبة</th>
                  </tr>
                </thead>
                <tbody>
                  {exams.map((e) => (
                    <tr key={e.id}>
                      <td>
                        <div className="cell-main">{e.title}</div>
                        {e.term ? <div className="cell-sub">{e.term}</div> : null}
                      </td>
                      <td>{e.subject}</td>
                      <td>{EXAM_TYPES[e.type] || e.type}</td>
                      <td>{e.exam_date ? fmtDate(e.exam_date) : '—'}</td>
                      <td>{e.score === null || e.score === undefined ? <span className="muted">لم تُرصد</span> : shortNumber(e.score)}</td>
                      <td>{shortNumber(e.max_score)}</td>
                      <td>
                        <Badge tone={toneForPct(e.percentage)}>
                          {e.percentage === null || e.percentage === undefined ? '—' : fmtPercent(e.percentage)}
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
    </>
  );
}

export function MyAttendance() {
  const [data, setData] = useState(null);
  const [loading, setLoading] = useState(true);
  const [error, setError] = useState(null);

  const load = useCallback(async () => {
    try {
      const d = await api.get('/attendance/me');
      setData(d);
      setError(null);
    } catch (e) {
      setError(e.message || 'تعذر تحميل سجل الحضور');
    } finally {
      setLoading(false);
    }
  }, []);

  useEffect(() => {
    load();
  }, [load]);

  useRealtime(['attendance'], load);

  if (loading) return <Loading label="جارٍ تحميل سجل الحضور..." />;
  if (error) return <ErrorBox error={error} onRetry={load} />;

  const records = data?.records || [];
  const summary = data?.summary || { present: 0, absent: 0, late: 0, excused: 0, total: 0, rate: null };

  return (
    <>
      <PageHeader title="حضوري" subtitle="سجل حضورك وغيابك اليومي المعتمد من إدارة المدرسة." />

      <div className="stats">
        <StatCard label="أيام مسجلة" value={summary.total} icon="attendance" tone="blue" />
        <StatCard label={ATT_STATUS.present} value={summary.present} tone="green" />
        <StatCard label={ATT_STATUS.absent} value={summary.absent} tone="red" />
        <StatCard label={ATT_STATUS.late} value={summary.late} tone="amber" />
        <StatCard label={ATT_STATUS.excused} value={summary.excused} tone="blue" />
        <StatCard label="نسبة الحضور" value={summary.rate === null ? '—' : fmtPercent(summary.rate)} tone="green" />
      </div>

      <div className="card">
        <div className="card-head">
          <strong>السجل التفصيلي</strong>
        </div>
        <div className="card-body flush">
          {records.length === 0 ? (
            <Empty title="لا يوجد سجل حضور" text="لم يُسجَّل أي حضور لك حتى الآن." />
          ) : (
            <div className="table-wrap">
              <table className="table">
                <thead>
                  <tr>
                    <th>التاريخ</th>
                    <th>الحالة</th>
                    <th>ملاحظة</th>
                  </tr>
                </thead>
                <tbody>
                  {records.map((r) => (
                    <tr key={r.id}>
                      <td>{fmtDate(r.date)}</td>
                      <td>
                        <Badge tone={ATT_TONE[r.status] || 'neutral'}>{ATT_STATUS[r.status] || r.status}</Badge>
                      </td>
                      <td>{r.note || '—'}</td>
                    </tr>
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
