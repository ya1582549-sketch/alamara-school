export const SCHOOL_NAME = 'مدرسة العمارة الابتدائية المتوسطة للبنين';
export const PRINCIPAL_NAME = 'يزن المالكي';

export const GRADES = [1, 2, 3, 4, 5, 6, 7, 8, 9];
export const GRADE_NAMES = {
  1: 'الأول الابتدائي',
  2: 'الثاني الابتدائي',
  3: 'الثالث الابتدائي',
  4: 'الرابع الابتدائي',
  5: 'الخامس الابتدائي',
  6: 'السادس الابتدائي',
  7: 'الأول المتوسط',
  8: 'الثاني المتوسط',
  9: 'الثالث المتوسط',
};

export const ROLE_LABELS = { admin: 'مدير', teacher: 'معلم', student: 'طالب' };

export const STUDENT_STATUS = {
  active: 'منتظم',
  transferred: 'منقول',
  graduated: 'متخرج',
  suspended: 'موقوف',
};

export const ATT_STATUS = {
  present: 'حاضر',
  absent: 'غائب',
  late: 'متأخر',
  excused: 'غياب بعذر',
};

export const EXAM_TYPES = {
  exam: 'اختبار',
  quiz: 'اختبار قصير',
  homework: 'واجب',
  project: 'مشروع',
  participation: 'مشاركة',
};

export const AUDIENCE = {
  all: 'جميع أفراد المدرسة',
  students: 'جميع الطلاب',
  teachers: 'جميع المعلمين',
  class: 'فصل محدد',
};

export const gradeName = (g) => GRADE_NAMES[Number(g)] || `الصف ${g}`;
export const classLabel = (c) => (c ? `${gradeName(c.grade)} - شعبة ${c.section}` : '—');

const dateFmt = new Intl.DateTimeFormat('ar-SA-u-ca-gregory-nu-latn', { day: 'numeric', month: 'long', year: 'numeric' });

export function fmtDate(v) {
  if (!v) return '—';
  const d = new Date(v);
  if (Number.isNaN(d.getTime())) return String(v);
  return dateFmt.format(d);
}

export function fmtDateTime(v) {
  if (!v) return '—';
  const d = new Date(v);
  if (Number.isNaN(d.getTime())) return String(v);
  try {
    return new Intl.DateTimeFormat('ar-SA-u-ca-gregory-nu-latn', {
      day: 'numeric',
      month: 'long',
      year: 'numeric',
      hour: '2-digit',
      minute: '2-digit',
    }).format(d);
  } catch {
    return d.toLocaleString('ar');
  }
}

export function todayISO() {
  const now = new Date();
  const y = now.getFullYear();
  const m = String(now.getMonth() + 1).padStart(2, '0');
  const d = String(now.getDate()).padStart(2, '0');
  return `${y}-${m}-${d}`;
}

export function activityLabel(action) {
  const map = {
    'auth.login': 'تسجيل دخول',
    'setup.init': 'تهيئة النظام',
    'student.created': 'إضافة طالب',
    'student.updated': 'تعديل طالب',
    'student.deleted': 'حذف طالب',
    'student.password_reset': 'تغيير كلمة مرور',
    'student.transferred': 'نقل طالب',
    'teacher.created': 'إضافة معلم',
    'teacher.updated': 'تعديل معلم',
    'teacher.deleted': 'حذف معلم',
    'teacher.password_reset': 'تغيير كلمة مرور معلم',
    'teaching.assigned': 'إسناد معلم',
    'teaching.unassigned': 'إلغاء إسناد',
    'class.created': 'إنشاء فصل',
    'class.updated': 'تعديل فصل',
    'class.deleted': 'حذف فصل',
    'exam.created': 'إنشاء اختبار',
    'exam.updated': 'تعديل اختبار',
    'exam.deleted': 'حذف اختبار',
    'scores.saved': 'تسجيل درجات',
    'assignment.created': 'إنشاء واجب',
    'assignment.updated': 'تعديل واجب',
    'assignment.deleted': 'حذف واجب',
    'assignment.submitted': 'تسليم واجب',
    'attendance.saved': 'تسجيل حضور',
    'announcement.created': 'نشر إعلان',
    'announcement.updated': 'تعديل إعلان',
    'announcement.deleted': 'حذف إعلان',
    'password.changed': 'تغيير كلمة المرور',
  };
  return map[action] || action;
}

export function shortNumber(n) {
  if (n === null || n === undefined || Number.isNaN(Number(n))) return '—';
  return String(Math.round(Number(n) * 10) / 10);
}

export const fmtNumber = (n) => {
  if (n === null || n === undefined || Number.isNaN(Number(n))) return '—';
  return new Intl.NumberFormat('ar-SA-u-nu-latn').format(Number(n));
};

export const fmtPercent = (n) => {
  if (n === null || n === undefined || Number.isNaN(Number(n))) return '—';
  return `${Math.round(Number(n) * 10) / 10}%`;
};

// توليد كلمة مرور / رقم عشوائي قوي (أحرف كبيرة وصغيرة وأرقام)
export function randomCode(length = 8) {
  const letters = 'ABCDEFGHJKLMNPQRSTUVWXYZabcdefghijkmnpqrstuvwxyz';
  const digits = '23456789';
  const all = letters + digits;
  const pick = (set) => set[Math.floor(Math.random() * set.length)];
  const out = [pick(letters), pick('ABCDEFGHJKLMNPQRSTUVWXYZ'), pick(digits), pick(digits)];
  while (out.length < length) out.push(pick(all));
  // خلط عشوائي
  for (let i = out.length - 1; i > 0; i -= 1) {
    const j = Math.floor(Math.random() * (i + 1));
    [out[i], out[j]] = [out[j], out[i]];
  }
  return out.join('');
}

export const STATUS_TONE = { active: 'green', transferred: 'blue', graduated: 'gold', suspended: 'red' };
export const ATT_TONE = { present: 'green', absent: 'red', late: 'amber', excused: 'blue' };
