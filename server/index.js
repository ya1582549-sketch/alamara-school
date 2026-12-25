import express from 'express';
import fs from 'node:fs';
import path from 'node:path';
import { fileURLToPath } from 'node:url';
import { isConfigured } from './supabase.js';
import { authenticate, requireRole } from './auth.js';
import { registerSse } from './util.js';
import { setupRouter } from './routes/setup.js';
import { authRouter } from './routes/auth.js';
import { studentsRouter } from './routes/students.js';
import { teachersRouter, teachingRouter } from './routes/teachers.js';
import { classesRouter } from './routes/classes.js';
import { examsRouter, resultsRouter } from './routes/exams.js';
import { assignmentsRouter } from './routes/assignments.js';
import { attendanceRouter } from './routes/attendance.js';
import { announcementsRouter } from './routes/announcements.js';
import { reportsRouter } from './routes/reports.js';
import { logsRouter } from './routes/logs.js';

const __dirname = path.dirname(fileURLToPath(import.meta.url));
const distDir = path.resolve(__dirname, '..', 'dist');
const indexHtml = path.join(distDir, 'index.html');

const app = express();
app.disable('x-powered-by');
app.set('trust proxy', 1);
app.use(express.json({ limit: '1mb' }));

app.use((req, res, next) => {
  res.set('X-Content-Type-Options', 'nosniff');
  res.set('X-Frame-Options', 'DENY');
  res.set('Referrer-Policy', 'no-referrer');
  res.set('Permissions-Policy', 'camera=(), microphone=(), geolocation=()');
  next();
});

app.get('/api/health', (req, res) => {
  res.json({ ok: true, configured: isConfigured, time: new Date().toISOString() });
});

// مسارات عامة
app.use('/api/setup', setupRouter);
app.use('/api/auth', authRouter);

// البث الفوري (EventSource لا يدعم الترويسات، لذلك يُقبل الرمز عبر ?token=)
app.get(
  '/api/events',
  (req, res, next) => {
    if (req.query.token && !req.headers.authorization) {
      req.headers.authorization = `Bearer ${req.query.token}`;
    }
    next();
  },
  authenticate,
  (req, res) => {
    registerSse(req, res, req.user);
  }
);

// بقية مسارات API تتطلب مصادقة
app.use('/api', authenticate);
app.use('/api/students', studentsRouter);
app.use('/api/teachers', requireRole('admin'), teachersRouter);
app.use('/api/teaching', requireRole('admin'), teachingRouter);
app.use('/api/classes', classesRouter);
app.use('/api/exams', examsRouter);
app.use('/api/results', resultsRouter);
app.use('/api/assignments', assignmentsRouter);
app.use('/api/attendance', attendanceRouter);
app.use('/api/announcements', announcementsRouter);
app.use('/api/reports', reportsRouter);
app.use('/api/logs', requireRole('admin'), logsRouter);
app.use('/api', (req, res) => res.status(404).json({ error: 'المسار المطلوب غير موجود' }));

// الملفات الثابتة للواجهة
if (fs.existsSync(distDir)) {
  app.use(
    express.static(distDir, {
      index: false,
      setHeaders: (res, filePath) => {
        if (filePath.includes(`${path.sep}assets${path.sep}`)) {
          res.set('Cache-Control', 'public, max-age=31536000, immutable');
        }
      },
    })
  );
}

// أي مسار آخر غير /api يُعاد إلى واجهة React (SPA)
app.use((req, res, next) => {
  if (req.method !== 'GET' || req.path.startsWith('/api')) return next();
  if (fs.existsSync(indexHtml)) {
    res.set('Cache-Control', 'no-cache');
    return res.sendFile(indexHtml);
  }
  res
    .status(503)
    .type('text/html; charset=utf-8')
    .send('<html lang="ar" dir="rtl"><body style="font-family:sans-serif;text-align:center;padding:40px"><h2>الواجهة غير مبنية بعد</h2><p>نفّذ أمر البناء: <code>npm run build</code></p></body></html>');
});

// معالج الأخطاء
app.use((err, req, res, next) => {
  if (res.headersSent) return next(err);
  if (err?.type === 'entity.parse.failed') {
    return res.status(400).json({ error: 'صيغة الطلب غير صحيحة' });
  }
  if (!err?.expose) console.error('[server error]', err);
  res.status(err?.status || 500).json({ error: err?.expose ? err.message : 'حدث خطأ غير متوقع في الخادم' });
});

const PORT = Number(process.env.PORT) || 3000;
const HOST = '0.0.0.0';
app.listen(PORT, HOST, () => {
  console.log(`[alamara-school] server listening on http://${HOST}:${PORT} (supabase configured: ${isConfigured})`);
});
