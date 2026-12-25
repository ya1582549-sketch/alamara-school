import React, { useEffect, useState } from 'react';
import { NavLink, Outlet, useLocation } from 'react-router-dom';
import { useAuth } from '../auth.jsx';
import Icon from '../components/icons.jsx';
import { ROLE_LABELS, SCHOOL_NAME, classLabel } from '../utils.js';

export default function Layout() {
  const { user, student, logout } = useAuth();
  const [open, setOpen] = useState(false);
  const location = useLocation();

  useEffect(() => {
    setOpen(false);
  }, [location.pathname]);

  const role = user?.role;
  const items = [
    { to: '/', label: 'لوحة التحكم', icon: 'dashboard', end: true, roles: ['admin', 'teacher', 'student'] },
    ...(role === 'student'
      ? [
          { to: '/results', label: 'نتائجي', icon: 'results' },
          { to: '/attendance', label: 'حضوري', icon: 'attendance' },
        ]
      : [
          { to: '/students', label: role === 'admin' ? 'الطلاب' : 'طلاب فصولي', icon: 'students' },
          { to: '/classes', label: role === 'admin' ? 'الفصول والصفوف' : 'فصولي', icon: 'classes' },
          { to: '/exams', label: 'الاختبارات والدرجات', icon: 'exams' },
          { to: '/attendance', label: 'الحضور والغياب', icon: 'attendance' },
          { to: '/reports', label: 'التقارير والإحصائيات', icon: 'reports' },
        ]),
    ...(role === 'admin' ? [{ to: '/teachers', label: 'المعلمون', icon: 'teachers' }] : []),
    { to: '/assignments', label: 'الواجبات', icon: 'assignments' },
    { to: '/announcements', label: 'الإعلانات', icon: 'announcements' },
    ...(role === 'admin' ? [{ to: '/logs', label: 'سجل التعديلات', icon: 'logs' }] : []),
  ];

  const itemsFor = (key) => items.map((it) => (it.to === key ? { ...it } : null)).filter(Boolean);

  const groups = [
    itemsFor('/'),
    itemsFor('/students'),
    itemsFor('/teachers'),
    itemsFor('/classes'),
    itemsFor('/exams'),
    itemsFor('/results'),
    itemsFor('/attendance'),
    itemsFor('/assignments'),
    itemsFor('/announcements'),
    itemsFor('/reports'),
    itemsFor('/logs'),
  ].filter((g) => g.length);

  const pageTitle = items.find((it) => it.to === location.pathname)?.label || 'لوحة التحكم';

  return (
    <div className="app-shell">
      <aside className={`sidebar ${open ? 'open' : ''}`}>
        <div className="sidebar-brand">
          <span className="emblem small"><Icon name="book" size={22} /></span>
          <div>
            <strong>مدرسة العمارة</strong>
            <span className="sb-sub">الابتدائية والمتوسطة للبنين</span>
          </div>
        </div>
        <nav className="nav">
          {groups.map((g, idx) => (
            <React.Fragment key={idx}>
              {idx > 0 && <div className="nav-sep" />}
              {g.map((it) => (
                <NavLink key={it.to} to={it.to} end={it.end}>
                  <Icon name={it.icon} size={19} />
                  <span>{it.label}</span>
                </NavLink>
              ))}
            </React.Fragment>
          ))}
        </nav>
        <div className="sidebar-foot">
          <div style={{ fontSize: 12, opacity: 0.75, lineHeight: 1.7 }}>
            <strong>{SCHOOL_NAME}</strong>
            <br />
            مدير المدرسة: يزن المالكي
          </div>
        </div>
      </aside>
      {open && <div className="sidebar-overlay" onClick={() => setOpen(false)} />}
      <div className="main">
        <header className="topbar">
          <button type="button" className="icon-btn menu-btn" onClick={() => setOpen(true)} aria-label="القائمة">
            <Icon name="menu" size={22} />
          </button>
          <div className="topbar-title">{pageTitle}</div>
          <span className="live-pill" title="تُحدَّث البيانات تلقائياً عند تغييرها">
            <span className="live-dot" /> تحديث فوري
          </span>
          <div className="user-chip">
            <span className="avatar"><Icon name="profile" size={18} /></span>
            <span>
              <span className="uc-name">{user?.full_name}</span>
              <span className="uc-role">
                {ROLE_LABELS[role]}
                {student?.class ? ` • ${classLabel(student.class)}` : ''}
              </span>
            </span>
          </div>
          <button type="button" className="icon-btn" onClick={logout} title="تسجيل الخروج" aria-label="تسجيل الخروج">
            <Icon name="logout" size={20} />
          </button>
        </header>
        <main className="content">
          <Outlet />
        </main>
      </div>
    </div>
  );
}
