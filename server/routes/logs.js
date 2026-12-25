import { Router } from 'express';
import { admin } from '../supabase.js';
import { h, httpError, clean } from '../util.js';

export const logsRouter = Router();

logsRouter.get(
  '/',
  h(async (req, res) => {
    if (req.user.role !== 'admin') throw httpError(403, 'سجل التعديلات متاح للمدير فقط');
    const limit = Math.min(Math.max(Number(req.query.limit) || 100, 1), 500);
    let q = admin
      .from('activity_log')
      .select('*')
      .order('created_at', { ascending: false })
      .limit(limit);
    if (req.query.action) q = q.eq('action', String(req.query.action));
    if (req.query.actor_role) q = q.eq('actor_role', String(req.query.actor_role));
    if (req.query.q) {
      const term = String(clean(req.query.q, 100)).replace(/[%,()]/g, ' ');
      if (term) q = q.or(`summary.ilike.%${term}%,actor_name.ilike.%${term}%,action.ilike.%${term}%`);
    }
    const { data, error } = await q;
    if (error) throw httpError(500, 'تعذر جلب سجل التعديلات');
    res.json(data || []);
  })
);
