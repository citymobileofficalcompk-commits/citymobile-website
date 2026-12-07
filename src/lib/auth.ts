import { querySingle } from './turso';
import bcrypt from 'bcryptjs';

export const auth = {
  async getUser() {
    if (typeof window === 'undefined') return { data: { user: null } };
    const token = localStorage.getItem('cm-admin-token');
    if (!token) return { data: { user: null } };
    try {
      const [payloadStr, signature] = token.split('.');
      if (!payloadStr || !signature) {
        return { data: { user: null } };
      }
      // Verify signature to prevent tampering
      const expectedSignature = btoa(payloadStr + '_citymobile_secret');
      if (signature !== expectedSignature) {
        return { data: { user: null } };
      }
      const payload = JSON.parse(atob(payloadStr));
      if (payload.exp && payload.exp < Date.now()) {
        localStorage.removeItem('cm-admin-token');
        return { data: { user: null } };
      }
      return { data: { user: { email: payload.email } } };
    } catch (e) {
      return { data: { user: null } };
    }
  },
  
  async signInWithPassword({ email, password }: { email: string; password: string }) {
    try {
      const normalizedEmail = String(email || '').trim().toLowerCase();
      const rawPassword = String(password || '');
      if (!normalizedEmail || !rawPassword) {
        return { data: null, error: { message: 'Email and password are required' } };
      }

      // Simple client-side brute-force protection (5 attempts -> 60s lockout)
      const lockKey = 'cm-admin-lockout';
      const attemptsKey = 'cm-admin-attempts';
      if (typeof window !== 'undefined') {
        const lockUntil = Number(sessionStorage.getItem(lockKey) || '0');
        if (lockUntil > Date.now()) {
          const secs = Math.ceil((lockUntil - Date.now()) / 1000);
          return { data: null, error: { message: `Too many failed attempts. Try again in ${secs}s.` } };
        }
      }

      const admin = await querySingle('SELECT id, email, password_hash FROM admins WHERE LOWER(email) = ?', [normalizedEmail]);
      if (!admin || !bcrypt.compareSync(rawPassword, admin.password_hash)) {
        if (typeof window !== 'undefined') {
          const attempts = Number(sessionStorage.getItem(attemptsKey) || '0') + 1;
          sessionStorage.setItem(attemptsKey, String(attempts));
          if (attempts >= 5) {
            sessionStorage.setItem(lockKey, String(Date.now() + 60_000));
            sessionStorage.setItem(attemptsKey, '0');
          }
        }
        return { data: null, error: { message: 'Invalid email or password' } };
      }

      if (typeof window !== 'undefined') {
        sessionStorage.removeItem(attemptsKey);
        sessionStorage.removeItem(lockKey);
      }
      
      const payload = {
        email: admin.email,
        exp: Date.now() + 24 * 60 * 60 * 1000 // 1 day
      };
      const payloadStr = btoa(JSON.stringify(payload));
      const signature = btoa(payloadStr + '_citymobile_secret');
      const token = `${payloadStr}.${signature}`;
      
      localStorage.setItem('cm-admin-token', token);
      return { data: { user: { email: admin.email } }, error: null };
    } catch (err: any) {
      console.error('Auth error:', err);
      return { data: null, error: { message: err.message || 'An error occurred during authentication' } };
    }
  },
  
  async signOut() {
    localStorage.removeItem('cm-admin-token');
    return { error: null };
  }
};

