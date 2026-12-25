import React, { useCallback, useEffect, useMemo, useState } from 'react';
import { api, useRealtime } from '../api.js';
import { Loading, Empty, ErrorBox, useToast, PageHeader, Badge } from '../components/ui.jsx';
import { ATT_STATUS, ATT_TONE, classLabel, fmtDate, todayISO } from '../utils.js';

const STATUS_KEYS = ['present', 'absent', 'late', 'excused'];

export default function Attendance() {
  const toast = useToast();
  const [classes, setClasses] = useState([]);
  const [classId, setClassId] = useState('');
  const [date, setDate] = useState(todayISO());
  const [data, setData] = useState(null);
  const [records, setRecords] = useState({});
  const [notes, setNotes] = useState({});
  const [loading, setLoading] = useState(true);
  const [loadError, setLoadError] = useState(null);
  const [saving, setSaving] = useState(false);
  const [savedOnce, setSavedOnce] = useState(false);

  useEffect(() => {
    let cancelled = false;
    (async () => {
      try {
        const cls = await api.get('/classes');
        const list = Array.isArray(cls) ? cls : [];
        if (cancelled) return;
        setClasses(list);
        if (list.length) setClassId((prev) => prev || list[0].id);
        else setLoading(false);
      } catch (e) {
        if (!cancelled) {
          setLoadError(e.message || 'تعذر تحميل الفصول');
          setLoading(false);
        }
      }
    })();
    return () => { cancelled = true; };
  }, []);

  const loadDay = useCallback(async (cid, d) => {
    if (!cid || !d) return;
    setLoading(true);
    setLoadError(null);
    try {
      const res = await api.get(`/attendance?class_id=${encodeURIComponent(cid)}&date=${encodeURIComponent(d)}`);
      const rec = {};
      const nt = {};
      (res.students || []).forEach((s) => {
        rec[s.student_id] = s.status || 'present';
        nt[s.student_id] = s.note || '';
      });
      setData(res);
      setRecords(rec);
      setNotes(nt);
      setSavedOnce(Boolean(res.recorded));
    } catch (e) {
      setLoadError(e.message || 'تعذر تحميل سجل الحضور');
      setData(null);
    } finally {
      setLoading(false);
    }
  }, []);

  useEffect(() => {
    if (classId && date) loadDay(classId, date);
  }, [classId, date, loadDay]);

  useRealtime(['attendance', 'students', 'classes'], () => {
    if (classId && date) loadDay(classId, date);
  });

  const counts = useMemo(() => {
    const base = { present: 0, absent: 0, late: 0, excused: 0 };
    Object.values(records).forEach((st) => {
      if (base[st] !== undefined) base[st] += 1;
    });
    return base;
  }, [records]);

  const students = data?.students || [];

  const setAll = (status) => {
    const rec = {};
    students.forEach((s) => { rec[s.student_id] = status; });
    setRecords(rec);
  };

  const save = async () => {
    if (!students.length) return toast.error('لا يوجد طلاب في هذا الفصل');
    setSaving(true);
    try {
      const payload = students.map((s) => ({
        student_id: s.student_id,
        status: records[s.student_id] || 'present',
        note: (notes[s.student_id] || '').trim(),
      }));
      const res = await api.post('/attendance', { class_id: classId, date, records: payload });
      toast.success(`تم حفظ الحضور لعدد ${res.saved ?? payload.length} طالب`);
      setSavedOnce(true);
    } catch (e) {
      toast.error(e.message || 'تعذر حفظ الحضور');
    } finally {
      setSaving(false);
    }
  };

  if (loadError && classes.length === 0) return <ErrorBox error={loadError} onRetry={() => window.location.reload()} />;

  return (
    <>
      <PageHeader
        title="الحضور والغياب"
        subtitle="تسجيل حضور الطلاب اليومي لكل فصل، مع تحديد الغياب والتأخر والإذن والملاحظات."
      />

      {classes.length === 0 ? (
        <div className="card"><div className="card-body">
          <Empty title="لا توجد فصول متاحة" text="لا توجد فصول مسندة إليك حالياً. تواصل مع الإدارة لإسناد الفصول." />
        </div></div>
      ) : (
        <>
          <div className="card">
            <div className="card-head">
              <div className="filters">
                <select value={classId} onChange={(e) => setClassId(e.target.value)} aria-label="الفصل">
                  {classes.map((c) => (
                    <option key={c.id} value={c.id}>{classLabel(c)}</option>
                  ))}
                </select>
                <input
                  type="date"
                  value={date}
                  max={todayISO()}
                  onChange={(e) => setDate(e.target.value)}
                  aria-label="التاريخ"
                />
              </div>
              <div className="page-actions">
                <button type="button" className="btn btn-ghost btn-sm" disabled={!students.length} onClick={() => setAll('present')}>
                  الكل حاضر
                </button>
                <button type="button" className="btn btn-primary" disabled={saving || loading || !students.length} onClick={save}>
                  {saving ? 'جارٍ الحفظ...' : 'حفظ الحضور'}
                </button>
              </div>
            </div>
            <div className="card-body flush">
              {loading ? (
                <Loading label="جارٍ تحميل قائمة الطلاب..." />
              ) : loadError ? (
                <div className="alert alert-danger">{loadError}</div>
              ) : students.length === 0 ? (
                <Empty title="لا يوجد طلاب في هذا الفصل" text="أضف الطلاب إلى الفصل أولاً من صفحة الطلاب." />
              ) : (
                <div className="table-wrap">
                  <table className="table">
                    <thead>
                      <tr>
                        <th>الطالب</th>
                        <th>رقم الطالب</th>
                        <th>الحالة</th>
                        <th>ملاحظة</th>
                      </tr>
                    </thead>
                    <tbody>
                      {students.map((s) => {
                        const cur = records[s.student_id] || 'present';
                        return (
                          <tr key={s.student_id} className={`att-row ${cur}`}>
                            <td><div className="cell-main">{s.full_name}</div></td>
                            <td dir="ltr">{s.student_number}</td>
                            <td>
                              <div className="seg" role="group" aria-label={`حالة حضور ${s.full_name}`}>
                                {STATUS_KEYS.map((k) => (
                                  <button
                                    key={k}
                                    type="button"
                                    className={`btn btn-sm ${cur === k ? 'btn-primary' : 'btn-ghost'}`}
                                    aria-pressed={cur === k}
                                    onClick={() => setRecords((r) => ({ ...r, [s.student_id]: k }))}
                                  >
                                    {ATT_STATUS[k]}
                                  </button>
                                ))}
                              </div>
                            </td>
                            <td>
                              <input
                                value={notes[s.student_id] || ''}
                                onChange={(e) => setNotes((n) => ({ ...n, [s.student_id]: e.target.value }))}
                                placeholder="ملاحظة (اختياري)"
                                aria-label={`ملاحظة ${s.full_name}`}
                              />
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

          <div className="card">
            <div className="card-head">
              <strong>ملخص اليوم — {fmtDate(date)}</strong>
              {data && (
                <Badge tone={savedOnce ? 'green' : 'amber'}>
                  {savedOnce ? 'تم تسجيل الحضور' : 'لم يُسجَّل بعد'}
                </Badge>
              )}
            </div>
            <div className="card-body">
              <div className="stats">
                <div className="stat">
                  <div className="stat-top"><span className="stat-label">{ATT_STATUS.present}</span></div>
                  <div className="stat-num">{counts.present}</div>
                </div>
                <div className="stat">
                  <div className="stat-top"><span className="stat-label">{ATT_STATUS.absent}</span></div>
                  <div className="stat-num">{counts.absent}</div>
                </div>
                <div className="stat">
                  <div className="stat-top"><span className="stat-label">{ATT_STATUS.late}</span></div>
                  <div className="stat-num">{counts.late}</div>
                </div>
                <div className="stat">
                  <div className="stat-top"><span className="stat-label">{ATT_STATUS.excused}</span></div>
                  <div className="stat-num">{counts.excused}</div>
                </div>
              </div>
              <div className="alert alert-info">
                الحضور الافتراضي لكل طالب لم يُسجَّل له شيء هو «حاضر». اضغط «حفظ الحضور» لتثبيت الحالة في قاعدة البيانات.
              </div>
            </div>
          </div>
        </>
      )}
    </>
  );
}
