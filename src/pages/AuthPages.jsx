import React, { useState } from 'react';
import { Navigate, useNavigate } from 'react-router-dom';
import { useAuth } from '../auth.jsx';
import { api } from '../api.js';
import { Field, ErrorBox } from '../components/ui.jsx';
import Icon from '../components/icons.jsx';
import { SCHOOL_NAME, PRINCIPAL_NAME } from '../utils.js';

function BrandSide() {
  return (
    <section className="auth-brand">
      <div className="auth-brand-inner">
        <div className="emblem">
          <Icon name="book" size={34} />
        </div>
        <h1>{SCHOOL_NAME}</h1>
        <p className="tagline">المنصة التعليمية الرسمية لإدارة الطلاب والدرجات والحضور</p>
        <div className="auth-features">
          <div><Icon name="check" size={18} /> إدارة كاملة للطلاب والفصول والنتائج</div>
          <div><Icon name="check" size={18} /> حسابات منفصلة للمدير والمعلم والطالب</div>
          <div><Icon name="check" size={18} /> تحديث فوري للبيانات بين جميع المستخدمين</div>
          <div><Icon name="check" size={18} /> سجل تعديلات كامل وحماية لبيانات الطلاب</div>
        </div>
        <div className="principal-card">
          <span className="avatar"><Icon name="profile" size={20} /></span>
          <span>
            <span className="pc-label">مدير المدرسة</span>
            <span className="pc-name">{PRINCIPAL_NAME}</span>
          </span>
        </div>
      </div>
    </section>
  );
}

export function SetupPage() {
  const { setup, refreshSetup } = useAuth();
  const navigate = useNavigate();
  const [form, setForm] = useState({ full_name: PRINCIPAL_NAME, login_code: 'yazan', password: '', confirm: '' });
  const [error, setError] = useState('');
  const [busy, setBusy] = useState(false);

  if (!setup) {
    return (
      <div className="system-page">
        <div className="loading-box">جارٍ فحص حالة النظام...</div>
      </div>
    );
  }

  if (setup.configured && setup.schema_ready && setup.initialized) {
    return <Navigate to="/login" replace />;
  }

  const submit = async (e) => {
    e.preventDefault();
    setError('');
    if (!form.full_name.trim()) return setError('اسم المدير مطلوب');
    if (!/^[A-Za-z0-9._-]{3,40}$/.test(form.login_code.trim())) return setError('اسم المستخدم يجب أن يكون 3 أحرف على الأقل (حروف إنجليزية وأرقام فقط)');
    if (form.password.length < 6) return setError('كلمة المرور يجب أن لا تقل عن 6 أحرف');
    if (form.password !== form.confirm) return setError('كلمتا المرور غير متطابقتين');
    setBusy(true);
    try {
      await api.post('/setup/init', { full_name: form.full_name.trim(), login_code: form.login_code.trim(), password: form.password });
      await refreshSetup();
      navigate('/login', { replace: true });
    } catch (err) {
      setError(err.message || 'تعذر إكمال التهيئة');
    } finally {
      setBusy(false);
    }
  };

  const configured = setup.configured;
  const schemaReady = setup.schema_ready;

  return (
    <div className="system-page">
      <div className="system-card">
        <div className="emblem"><Icon name="lock" size={30} /></div>
        <h1>تهيئة المنصة</h1>
        <p className="muted">خطوات بسيطة لتشغيل المنصة على قاعدة بيانات Supabase الحقيقية.</p>
        <div className="steps-list">
          <div className={`step ${configured ? 'done' : ''}`}>
            <strong>١. ربط مشروع Supabase</strong>
            <p>
              {configured
                ? 'تم العثور على متغيرات Supabase في إعدادات البيئة.'
                : 'أضف المتغيرات في Settings → Environment variables: SUPABASE_URL و SUPABASE_ANON_KEY و SUPABASE_SERVICE_ROLE_KEY (أو اربط مشروع Supabase من Settings → Supabase).'}
            </p>
          </div>
          <div className={`step ${schemaReady ? 'done' : ''}`}>
            <strong>٢. تنفيذ مخطط قاعدة البيانات</strong>
            <p>
              {schemaReady
                ? 'تم إنشاء جداول قاعدة البيانات بنجاح.'
                : 'افتح SQL Editor في لوحة تحكم مشروع Supabase والصق محتوى الملف supabase/schema.sql من المستودع ثم نفّذه مرة واحدة.'}
            </p>
          </div>
          <div className={`step ${schemaReady && setup.initialized ? 'done' : ''}`}>
            <strong>٣. إنشاء حساب مدير المدرسة</strong>
            <p>يتم إنشاء حساب المدير مرة واحدة فقط، وبعدها يُدار كل شيء من لوحة التحكم.</p>
          </div>
        </div>

        {error && <ErrorBox error={error} />}

        {!configured && (
          <div className="alert alert-info" style={{ marginTop: 12 }}>
            بعد إضافة المتغيرات أعد تحميل الصفحة ليتعرف النظام عليها.
          </div>
        )}

        {configured && schemaReady && !setup.initialized && (
          <form onSubmit={submit} className="form-grid" style={{ marginTop: 16 }}>
            <Field label="اسم مدير المدرسة" required className="full">
              <input value={form.full_name} onChange={(e) => setForm({ ...form, full_name: e.target.value })} />
            </Field>
            <Field label="اسم المستخدم (للدخول)" required hint="حروف إنجليزية وأرقام، مثال: yazan">
              <input dir="ltr" value={form.login_code} onChange={(e) => setForm({ ...form, login_code: e.target.value })} autoComplete="username" />
            </Field>
            <Field label="كلمة المرور" required hint="6 أحرف على الأقل">
              <input type="password" value={form.password} onChange={(e) => setForm({ ...form, password: e.target.value })} autoComplete="new-password" />
            </Field>
            <Field label="تأكيد كلمة المرور" required className="full">
              <input type="password" value={form.confirm} onChange={(e) => setForm({ ...form, confirm: e.target.value })} autoComplete="new-password" />
            </Field>
            <div className="full">
              <button className="btn btn-primary btn-block" disabled={busy}>
                {busy ? 'جارٍ إنشاء الحساب...' : 'إنشاء حساب المدير والبدء'}
              </button>
            </div>
          </form>
        )}

        {configured && schemaReady && setup.initialized && (
          <div className="alert alert-ok">تمت تهيئة النظام مسبقاً.</div>
        )}
      </div>
    </div>
  );
}

export function LoginPage() {
  const { login, setup } = useAuth();
  const navigate = useNavigate();
  const [role, setRole] = useState('student');
  const [code, setCode] = useState('');
  const [password, setPassword] = useState('');
  const [show, setShow] = useState(false);
  const [error, setError] = useState('');
  const [busy, setBusy] = useState(false);

  const submit = async (e) => {
    e.preventDefault();
    setError('');
    if (!code.trim() || !password) return setError('يرجى إدخال الرقم/اسم المستخدم وكلمة المرور');
    setBusy(true);
    try {
      await login(role, code.trim(), password);
      navigate('/', { replace: true });
    } catch (err) {
      setError(err.message || 'تعذر تسجيل الدخول');
    } finally {
      setBusy(false);
    }
  };

  const roles = [
    { key: 'student', label: 'طالب' },
    { key: 'teacher', label: 'معلم' },
    { key: 'admin', label: 'مدير' },
  ];

  const placeholder =
    role === 'student' ? 'رقم الطالب (مثال: 2024001)' : role === 'teacher' ? 'اسم مستخدم المعلم' : 'اسم مستخدم المدير';

  return (
    <div className="auth-page">
      <BrandSide />
      <section className="auth-form-side">
        <div className="auth-card">
          <h2>تسجيل الدخول</h2>
          <p className="muted" style={{ marginBottom: 16 }}>
            اختر نوع الحساب ثم أدخل بيانات الدخول الخاصة بك.
          </p>
          {setup?.demo_notice ? <div className="alert alert-warn">{setup.demo_notice}</div> : null}
          <div className="role-tabs" role="tablist">
            {roles.map((r) => (
              <button
                key={r.key}
                type="button"
                role="tab"
                aria-selected={role === r.key}
                className={role === r.key ? 'active' : ''}
                onClick={() => {
                  setRole(r.key);
                  setError('');
                }}
              >
                {r.label}
              </button>
            ))}
          </div>
          <form onSubmit={submit}>
            <Field label={role === 'student' ? 'رقم الطالب' : 'اسم المستخدم'} required>
              <input value={code} onChange={(e) => setCode(e.target.value)} placeholder={placeholder} autoComplete="username" autoFocus />
            </Field>
            <Field label="كلمة المرور" required>
              <div className="pw-wrap">
                <input
                  type={show ? 'text' : 'password'}
                  value={password}
                  onChange={(e) => setPassword(e.target.value)}
                  placeholder="أدخل كلمة المرور"
                  autoComplete="current-password"
                />
                <button type="button" className="pw-toggle" onClick={() => setShow((s) => !s)} aria-label="إظهار كلمة المرور">
                  {show ? 'إخفاء' : 'إظهار'}
                </button>
              </div>
            </Field>
            {error && <ErrorBox error={error} />}
            <button className="btn btn-primary btn-block" disabled={busy} style={{ marginTop: 8 }}>
              {busy ? 'جارٍ التحقق...' : `دخول ${roles.find((r) => r.key === role)?.label}`}
            </button>
          </form>
          <p className="auth-footer-note">لا تملك بيانات الدخول؟ راجع إدارة المدرسة للحصول على رقمك وكلمة المرور.</p>
        </div>
      </section>
    </div>
  );
}
