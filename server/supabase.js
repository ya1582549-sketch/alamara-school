import { createClient } from '@supabase/supabase-js';

const url = process.env.SUPABASE_URL;
const serviceKey = process.env.SUPABASE_SERVICE_ROLE_KEY;
const anonKey = process.env.SUPABASE_ANON_KEY;

export const isConfigured = Boolean(url && serviceKey && anonKey);

export const admin = isConfigured
  ? createClient(url, serviceKey, { auth: { autoRefreshToken: false, persistSession: false } })
  : null;

export const authClient = isConfigured
  ? createClient(url, anonKey, { auth: { autoRefreshToken: false, persistSession: false } })
  : null;

export const EMAIL_DOMAIN = process.env.SCHOOL_EMAIL_DOMAIN || 'alamara.school';

export function loginEmail(code) {
  return `${String(code).trim().toLowerCase()}@${EMAIL_DOMAIN}`;
}

export const SCHOOL = {
  name: 'مدرسة العمارة الابتدائية المتوسطة للبنين',
  principal: 'يزن المالكي',
};
