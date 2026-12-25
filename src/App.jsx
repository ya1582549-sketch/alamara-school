import React from 'react';
import { Routes, Route, Navigate } from 'react-router-dom';
import { useAuth } from './auth.jsx';
import { ToastProvider, Loading } from './components/ui.jsx';
import { SetupPage, LoginPage } from './pages/AuthPages.jsx';
import Layout from './pages/Layout.jsx';
import Dashboard from './pages/Dashboard.jsx';
import Students from './pages/Students.jsx';
import Teachers from './pages/Teachers.jsx';
import Classes from './pages/Classes.jsx';
import Attendance from './pages/Attendance.jsx';
import Exams from './pages/Exams.jsx';
import Assignments from './pages/Assignments.jsx';
import Announcements from './pages/Announcements.jsx';
import Reports from './pages/Reports.jsx';
import Logs from './pages/Logs.jsx';
import { MyResults, MyAttendance } from './pages/StudentPages.jsx';

function StaffOnly({ roles, children }) {
  const { user } = useAuth();
  if (!user) return <Navigate to="/login" replace />;
  if (!roles.includes(user.role)) return <Navigate to="/" replace />;
  return children;
}

function Guarded({ children }) {
  const { user, setup, loading } = useAuth();
  if (loading) return <Loading label="جارٍ التحقق من الجلسة..." />;
  if (setup && !setup.configured) return <Navigate to="/setup" replace />;
  if (setup && setup.configured && !setup.schema_ready) return <Navigate to="/setup" replace />;
  if (setup && !setup.initialized) return <Navigate to="/setup" replace />;
  if (!user) return <Navigate to="/login" replace />;
  return children;
}

export default function App() {
  const { setup, user, loading } = useAuth();
  if (loading) {
    return (
      <div className="system-page">
        <Loading label="جارٍ تجهيز المنصة..." />
      </div>
    );
  }
  const ready = setup?.configured && setup?.schema_ready && setup?.initialized;
  return (
    <ToastProvider>
      <Routes>
        <Route path="/setup" element={<SetupPage />} />
        <Route path="/login" element={ready && !user ? <LoginPage /> : <Navigate to={ready ? '/' : '/setup'} replace />} />
        <Route
          element={
            <Guarded>
              <Layout />
            </Guarded>
          }
        >
          <Route path="/" element={<Dashboard />} />
          <Route path="/announcements" element={<Announcements />} />
          <Route path="/assignments" element={<Assignments />} />
          {user?.role === 'student' ? (
            <>
              <Route path="/results" element={<MyResults />} />
              <Route path="/attendance" element={<MyAttendance />} />
            </>
          ) : (
            <>
              <Route path="/exams" element={<Exams />} />
              <Route path="/attendance" element={<Attendance />} />
              <Route
                path="/students"
                element={
                  <StaffOnly roles={['admin', 'teacher']}>
                    <Students />
                  </StaffOnly>
                }
              />
              <Route
                path="/classes"
                element={
                  <StaffOnly roles={['admin', 'teacher']}>
                    <Classes />
                  </StaffOnly>
                }
              />
              <Route
                path="/reports"
                element={
                  <StaffOnly roles={['admin', 'teacher']}>
                    <Reports />
                  </StaffOnly>
                }
              />
            </>
          )}
          <Route
            path="/teachers"
            element={
              <StaffOnly roles={['admin']}>
                <Teachers />
              </StaffOnly>
            }
          />
          <Route
            path="/logs"
            element={
              <StaffOnly roles={['admin']}>
                <Logs />
              </StaffOnly>
            }
          />
        </Route>
        <Route path="*" element={<Navigate to={ready ? '/' : '/setup'} replace />} />
      </Routes>
    </ToastProvider>
  );
}
