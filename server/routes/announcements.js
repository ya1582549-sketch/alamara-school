import { Router } from 'express';
import { admin } from '../supabase.js';
import { h, httpError, requireFields, logActivity, broadcast } from '../util.js';
import { accessibleClassIds, assertClassAccess, classesMap, requireStudent } from '../access.js';

export const announcementsRouter = Router();

const AUDIENCES = ['all', 'students', 'teachers', 'class'];

export async function listAnnouncementsFor(user, limit = 100) {
  const { data: all, error } = await admin
    .from('announcements')
    .select('*')
    .order('pinned', { ascending: false })
    .order('created_at', { ascending: false })
    .limit(500);
  if (error) throw httpError(500, 'تعذر جلب الإعلانات');

  let visible = all || [];
  let classIds = [];
  let student = null;

  if (user.role === 'teacher') {
    classIds = await accessibleClassIds(user);
    visible = visible.filter(
      (a) =>
        a.created_by === user.id ||
        a.audience === 'all' ||
        a.audience === 'teachers' ||
        (a.audience === 'class' && classIds.includes(a.class_id))
    );
  } else if (user.role === 'student') {
    student = await requireStudent(user);
    visible = visible.filter(
      (a) =>
        a.audience === 'all' ||
        a.audience === 'students' ||
        (a.audience === 'class' && student.class_id && a.class_id === student.class_id)
    );
  }

  visible = visible.slice(0, limit);
  if (!visible.length) return [];

  const tids = [...new Set(visible.map((a) => a.created_by).filter(Boolean))];
  const [{ data: authors }, cmap] = await Promise.all([
    tids.length ? admin.from('profiles').select('id, full_name, role').in('id', tids) : Promise.resolve({ data: [] }),
    classesMap(),
  ]);
  const amap = new Map((authors || []).map((a) => [a.id, a]));
  return visible.map((a) => {
    const author = amap.get(a.created_by);
    const c = a.class_id ? cmap.get(a.class_id) : null;
    return {
      ...a,
      author_name: author?.full_name || 'إدارة المدرسة',
      author_role: author?.role || 'admin',
      class: c ? { id: c.id, grade: c.grade, section: c.section } : null,
      can_manage: user.role === 'admin' || (user.role === 'teacher' && a.created_by === user.id),
    };
  });
}

announcementsRouter.get(
  '/',
  h(async (req, res) => {
    res.json(await listAnnouncementsFor(req.user, 200));
  })
);

announcementsRouter.post(
  '/',
  h(async (req, res) => {
    const b = req.body || {};
    requireFields(b, ['title', 'body'], { title: 'عنوان الإعلان', body: 'نص الإعلان' });
    const audience = AUDIENCES.includes(b.audience) ? b.audience : 'all';
    let classId = null;
    if (audience === 'class') {
      if (!b.class_id) throw httpError(400, 'يرجى تحديد الفصل المستهدف');
      await assertClassAccess(req.user, b.class_id);
      classId = b.class_id;
    }
    if (req.user.role === 'teacher') {
      if (audience !== 'class') throw httpError(403, 'المعلم يمكنه نشر إعلان لفصله فقط');
    }
    const pinned = req.user.role === 'admin' ? Boolean(b.pinned) : false;

    const { data: row, error } = await admin
      .from('announcements')
      .insert({
        title: String(b.title).trim().slice(0, 150),
        body: String(b.body).trim().slice(0, 4000),
        audience,
        class_id: classId,
        pinned,
        created_by: req.user.id,
      })
      .select()
      .single();
    if (error) throw httpError(500, 'تعذر نشر الإعلان');
    await logActivity(req.user, 'announcement.created', 'announcement', row.id, `نشر إعلان "${row.title}"`);
    broadcast('announcements', { class_id: classId });
    const all = await listAnnouncementsFor(req.user, 200);
    res.status(201).json(all.find((a) => a.id === row.id) || row);
  })
);

announcementsRouter.patch(
  '/:id',
  h(async (req, res) => {
    const { data: a } = await admin.from('announcements').select('*').eq('id', req.params.id).maybeSingle();
    if (!a) throw httpError(404, 'الإعلان غير موجود');
    if (req.user.role !== 'admin' && a.created_by !== req.user.id) throw httpError(403, 'يمكنك تعديل إعلاناتك فقط');
    const b = req.body || {};
    const patch = {};
    if (b.title !== undefined) {
      const t = String(b.title).trim().slice(0, 150);
      if (!t) throw httpError(400, 'عنوان الإعلان مطلوب');
      patch.title = t;
    }
    if (b.body !== undefined) {
      const body = String(b.body).trim().slice(0, 4000);
      if (!body) throw httpError(400, 'نص الإعلان مطلوب');
      patch.body = body;
    }
    if (b.audience !== undefined && AUDIENCES.includes(b.audience)) patch.audience = b.audience;
    if ('class_id' in b) patch.class_id = b.class_id || null;
    if (b.pinned !== undefined && req.user.role === 'admin') patch.pinned = Boolean(b.pinned);
    if ((patch.audience === 'class' || a.audience === 'class') && patch.audience !== undefined) {
      const cid = patch.class_id !== undefined ? patch.class_id : a.class_id;
      if (!cid) throw httpError(400, 'يرجى تحديد الفصل المستهدف');
      await assertClassAccess(req.user, cid);
      patch.class_id = cid;
    }
    const { data: row, error } = await admin.from('announcements').update(patch).eq('id', a.id).select().single();
    if (error) throw httpError(500, 'تعذر تحديث الإعلان');
    await logActivity(req.user, 'announcement.updated', 'announcement', a.id, `تعديل الإعلان "${row.title}"`);
    broadcast('announcements', { class_id: row.class_id });
    res.json({ success: true });
  })
);

announcementsRouter.delete(
  '/:id',
  h(async (req, res) => {
    const { data: a } = await admin.from('announcements').select('*').eq('id', req.params.id).maybeSingle();
    if (!a) throw httpError(404, 'الإعلان غير موجود');
    if (req.user.role !== 'admin' && a.created_by !== req.user.id) throw httpError(403, 'يمكنك حذف إعلاناتك فقط');
    const { error } = await admin.from('announcements').delete().eq('id', a.id);
    if (error) throw httpError(500, 'تعذر حذف الإعلان');
    await logActivity(req.user, 'announcement.deleted', 'announcement', a.id, `حذف الإعلان "${a.title}"`);
    broadcast('announcements', { class_id: a.class_id });
    res.json({ success: true });
  })
);
