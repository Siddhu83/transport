/**
 * Admin Control Tower Authentication Service
 * Manages JWT storage, session verification against /api/v1/auth/me,
 * and authorization headers for protected admin API requests.
 */

import { ENDPOINTS } from '../config/api';

export interface AdminUser {
  id: string;
  email: string;
  name: string;
  role: string;
  assignedBusId?: string | null;
  assignedRouteId?: string | null;
}

const TOKEN_KEY = 'ats_token';
const USER_KEY = 'ats_admin_user';
export const AUTH_EXPIRED_EVENT = 'ats-auth-expired';

export class AuthService {
  public static getToken(): string | null {
    if (typeof window === 'undefined') return null;
    const token = localStorage.getItem(TOKEN_KEY);
    return token && token.trim().length > 0 ? token : null;
  }

  public static getUser(): AdminUser | null {
    if (typeof window === 'undefined') return null;
    const raw = localStorage.getItem(USER_KEY);
    if (!raw) return null;
    try {
      return JSON.parse(raw) as AdminUser;
    } catch {
      return null;
    }
  }

  public static getAuthHeaders(): Record<string, string> {
    const token = this.getToken();
    return token ? { Authorization: `Bearer ${token}` } : {};
  }

  public static saveSession(token: string, user: AdminUser): void {
    localStorage.setItem(TOKEN_KEY, token);
    localStorage.setItem(USER_KEY, JSON.stringify(user));
  }

  public static clearSession(): void {
    localStorage.removeItem(TOKEN_KEY);
    localStorage.removeItem(USER_KEY);
  }

  public static notifyAuthExpired(): void {
    this.clearSession();
    if (typeof window !== 'undefined') {
      window.dispatchEvent(new CustomEvent(AUTH_EXPIRED_EVENT));
    }
  }

  /**
   * Authenticates an admin user via POST /api/v1/auth/login.
   * Rejects non-admin roles before persisting the token.
   */
  public static async login(
    email: string,
    password: string,
    allowedRoles: string[] = ['SUPER_ADMIN']
  ): Promise<AdminUser> {
    this.clearSession();

    let res: Response;
    try {
      res = await fetch(ENDPOINTS.AUTH_LOGIN, {
        method: 'POST',
        headers: { 'Content-Type': 'application/json' },
        body: JSON.stringify({ email: email.trim(), password }),
      });
    } catch {
      throw new Error('Unable to reach authentication server. Please verify the backend API is running.');
    }

    const data = await res.json().catch(() => null);
    if (!res.ok || !data?.token || !data?.user) {
      throw new Error(data?.message || 'Invalid email or password');
    }

    if (!allowedRoles.includes(data.user.role)) {
      throw new Error(
        `Access denied: role '${data.user.role}' is not authorized for Control Tower access.`
      );
    }

    this.saveSession(data.token, data.user as AdminUser);
    return data.user as AdminUser;
  }

  /**
   * Resets a SUPER_ADMIN password using the server-verified recovery key.
   */
  public static async resetAdminPassword(
    email: string,
    recoveryKey: string,
    newPassword: string
  ): Promise<string> {
    let res: Response;
    try {
      res = await fetch(ENDPOINTS.AUTH_ADMIN_RESET_PASSWORD, {
        method: 'POST',
        headers: { 'Content-Type': 'application/json' },
        body: JSON.stringify({
          email: email.trim(),
          recoveryKey: recoveryKey.trim(),
          newPassword,
        }),
      });
    } catch {
      throw new Error('Unable to reach authentication server. Please verify the backend API is running.');
    }

    const data = await res.json().catch(() => null);
    if (!res.ok) {
      throw new Error(data?.message || 'Unable to reset admin password');
    }

    return data?.message || 'Admin password updated successfully.';
  }

  /**
   * Verifies stored JWT against GET /api/v1/auth/me and enforces role membership.
   */
  public static async verifySession(
    allowedRoles: string[] = ['SUPER_ADMIN']
  ): Promise<AdminUser | null> {
    const token = this.getToken();
    if (!token) return null;

    try {
      const res = await fetch(ENDPOINTS.AUTH_ME, {
        headers: { Authorization: `Bearer ${token}` },
      });

      if (!res.ok) {
        this.clearSession();
        return null;
      }

      const data = await res.json().catch(() => null);
      const user = data?.user as AdminUser | undefined;
      if (!user || !allowedRoles.includes(user.role)) {
        this.clearSession();
        return null;
      }

      this.saveSession(token, user);
      return user;
    } catch {
      return null;
    }
  }
}
