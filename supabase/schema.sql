-- =====================================================================
-- مدرسة العمارة الابتدائية المتوسطة للبنين
-- مخطط قاعدة البيانات لمنصة Supabase (نفّذ هذا الملف كاملاً في SQL Editor)
-- =====================================================================
create extension if not exists pgcrypto;

-- 1) الملفات الشخصية (ترتبط بحسابات Supabase Auth)
create table if not exists public.profiles (
  id uuid primary key references auth.users(id) on delete cascade,
  role text not null check (role in ('admin','teacher','student')),
  full_name text not null,
  login_code text not null unique,
  email text not null unique,
  phone text,
  active boolean not null default true,
  created_at timestamptz not null default now()
);

-- 2) الصفوف والفصول
create table if not exists public.classes (
  id uuid primary key default gen_random_uuid(),
  grade int not null check (grade between 1 and 9),
  section text not null,
  academic_year text not null default '1447هـ - 2026م',
  room text,
  homeroom_teacher_id uuid references public.profiles(id) on delete set null,
  created_at timestamptz not null default now(),
  unique (grade, section, academic_year)
);

-- 3) المعلمون
create table if not exists public.teachers (
  id uuid primary key default gen_random_uuid(),
  profile_id uuid not null unique references public.profiles(id) on delete cascade,
  specialization text,
  qualification text,
  hire_date date,
  notes text,
  created_at timestamptz not null default now()
);

-- 4) إسناد المعلمين للفصول والمواد
create table if not exists public.teaching_assignments (
  id uuid primary key default gen_random_uuid(),
  teacher_id uuid not null references public.profiles(id) on delete cascade,
  class_id uuid not null references public.classes(id) on delete cascade,
  subject text not null,
  created_at timestamptz not null default now(),
  unique (teacher_id, class_id, subject)
);

-- 5) الطلاب
create table if not exists public.students (
  id uuid primary key default gen_random_uuid(),
  profile_id uuid not null unique references public.profiles(id) on delete cascade,
  student_number text not null unique,
  full_name text not null,
  grade int not null check (grade between 1 and 9),
  class_id uuid references public.classes(id) on delete set null,
  guardian_name text,
  guardian_phone text,
  guardian_relation text,
  birth_date date,
  address text,
  status text not null default 'active' check (status in ('active','transferred','graduated','suspended')),
  enrollment_date date not null default current_date,
  notes text,
  created_at timestamptz not null default now(),
  updated_at timestamptz not null default now()
);

-- 6) سجل نقل الطلاب بين الفصول
create table if not exists public.class_transfers (
  id uuid primary key default gen_random_uuid(),
  student_id uuid not null references public.students(id) on delete cascade,
  from_class_id uuid references public.classes(id) on delete set null,
  to_class_id uuid references public.classes(id) on delete set null,
  reason text,
  transferred_by uuid references public.profiles(id) on delete set null,
  created_at timestamptz not null default now()
);

-- 7) الاختبارات والتقييمات
create table if not exists public.exams (
  id uuid primary key default gen_random_uuid(),
  title text not null,
  type text not null default 'exam' check (type in ('exam','quiz','homework','project','participation')),
  subject text not null,
  class_id uuid not null references public.classes(id) on delete cascade,
  teacher_id uuid references public.profiles(id) on delete set null,
  max_score numeric not null default 100 check (max_score > 0),
  exam_date date,
  term text,
  published boolean not null default true,
  created_at timestamptz not null default now()
);

-- 8) الدرجات
create table if not exists public.scores (
  id uuid primary key default gen_random_uuid(),
  exam_id uuid not null references public.exams(id) on delete cascade,
  student_id uuid not null references public.students(id) on delete cascade,
  score numeric check (score >= 0),
  recorded_by uuid references public.profiles(id) on delete set null,
  updated_at timestamptz not null default now(),
  unique (exam_id, student_id)
);

-- 9) الحضور والغياب
create table if not exists public.attendance (
  id uuid primary key default gen_random_uuid(),
  student_id uuid not null references public.students(id) on delete cascade,
  class_id uuid references public.classes(id) on delete set null,
  date date not null,
  status text not null check (status in ('present','absent','late','excused')),
  note text,
  recorded_by uuid references public.profiles(id) on delete set null,
  created_at timestamptz not null default now(),
  unique (student_id, date)
);

-- 10) الواجبات
create table if not exists public.assignments (
  id uuid primary key default gen_random_uuid(),
  title text not null,
  description text,
  class_id uuid not null references public.classes(id) on delete cascade,
  subject text not null,
  teacher_id uuid references public.profiles(id) on delete set null,
  due_date date,
  created_at timestamptz not null default now()
);

-- 11) تسليم الواجبات من الطلاب
create table if not exists public.assignment_submissions (
  id uuid primary key default gen_random_uuid(),
  assignment_id uuid not null references public.assignments(id) on delete cascade,
  student_id uuid not null references public.students(id) on delete cascade,
  status text not null default 'submitted' check (status in ('submitted','late','completed')),
  delivered_at timestamptz not null default now(),
  unique (assignment_id, student_id)
);

-- 12) الإعلانات المدرسية
create table if not exists public.announcements (
  id uuid primary key default gen_random_uuid(),
  title text not null,
  body text not null,
  audience text not null default 'all' check (audience in ('all','students','teachers','class')),
  class_id uuid references public.classes(id) on delete cascade,
  pinned boolean not null default false,
  created_by uuid references public.profiles(id) on delete set null,
  created_at timestamptz not null default now()
);

-- 13) سجل جميع التعديلات
create table if not exists public.activity_log (
  id uuid primary key default gen_random_uuid(),
  actor_id uuid references public.profiles(id) on delete set null,
  actor_name text not null,
  actor_role text not null,
  action text not null,
  entity_type text not null,
  entity_id uuid,
  description text not null,
  details jsonb,
  created_at timestamptz not null default now()
);

create index if not exists idx_students_class on public.students(class_id);
create index if not exists idx_students_grade on public.students(grade);
create index if not exists idx_scores_exam on public.scores(exam_id);
create index if not exists idx_scores_student on public.scores(student_id);
create index if not exists idx_attendance_student on public.attendance(student_id);
create index if not exists idx_attendance_date on public.attendance(date);
create index if not exists idx_activity_log_created on public.activity_log(created_at desc);
create index if not exists idx_exams_class on public.exams(class_id);
create index if not exists idx_assignments_class on public.assignments(class_id);

-- =====================================================================
-- الحماية: تفعيل RLS على جميع الجداول بدون أي سياسات عامة.
-- الوصول للمتصفح غير ممكن إطلاقاً عبر مفتاح anon؛ كل القراءة والكتابة
-- تتم عبر خادم المنصة الذي يتحقق من الجلسة والدور ثم يستخدم مفتاح الخدمة.
-- =====================================================================
alter table public.profiles enable row level security;
alter table public.classes enable row level security;
alter table public.teachers enable row level security;
alter table public.teaching_assignments enable row level security;
alter table public.students enable row level security;
alter table public.class_transfers enable row level security;
alter table public.exams enable row level security;
alter table public.scores enable row level security;
alter table public.attendance enable row level security;
alter table public.assignments enable row level security;
alter table public.assignment_submissions enable row level security;
alter table public.announcements enable row level security;
alter table public.activity_log enable row level security;
