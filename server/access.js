import { admin } from './supabase.js';
import { httpError } from './util.js';

// الفصول التي يحق للمعلم الوصول إليها: فصل الإشراف + الفصول التي يدرّس فيها
export async function teacherClassIds(profileId) {
  const [{ data: homeroom }, { data: assign }] = await Promise.all([
    admin.from('classes').select('id').eq('homeroom_teacher_id', profileId),
    admin.from('teaching_assignments').select('class_id').eq('teacher_id', profileId),
  ]);
  const ids = new Set();
  (homeroom || []).forEach((c) => ids.add(c.id));
  (assign || []).forEach((a) => ids.add(a.class_id));
  return [...ids];
}

export async function accessibleClassIds(user) {
  if (user.role === 'admin') {
    const { data } = await admin.from('classes').select('id');
    return (data || []).map((c) => c.id);
  }
  if (user.role === 'teacher') return teacherClassIds(user.id);
  return [];
}

export async function assertClassAccess(user, classId) {
  if (!classId) throw httpError(400, 'الفصل مطلوب');
  const { data: cls } = await admin.from('classes').select('*').eq('id', classId).maybeSingle();
  if (user.role === 'admin') {
    if (!cls) throw httpError(404, 'الفصل غير موجود');
    return cls;
  }
  if (user.role === 'teacher') {
    const ids = await teacherClassIds(user.id);
    if (!ids.includes(classId)) throw httpError(403, 'غير مصرح لك بالوصول إلى هذا الفصل');
    if (!cls) throw httpError(404, 'الفصل غير موجود');
    return cls;
  }
  throw httpError(403, 'غير مصرح لك بالوصول إلى هذا الفصل');
}

export async function getStudentByProfile(profileId) {
  const { data } = await admin
    .from('students')
    .select('*')
    .eq('profile_id', profileId)
    .maybeSingle();
  return data;
}

export async function requireStudent(req) {
  const student = await getStudentByProfile(req.user.id);
  if (!student) throw httpError(403, 'لا يوجد سجل طالب مرتبط بهذا الحساب');
  return student;
}

// جلب خريطة الفصول { id: {grade, section} }
export async function classesMap() {
  const { data } = await admin.from('classes').select('id, grade, section, academic_year, room');
  const map = new Map();
  (data || []).forEach((c) => map.set(c.id, c));
  return map;
}
