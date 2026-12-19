'use client';

export type PortalRole = 'admin' | 'operator' | 'juri' | 'media' | 'td';

export interface AdminSession {
  email: string;
  loggedIn: boolean;
}

export interface OperatorSession {
  username: string;
  arena: 'A' | 'B' | 'C' | 'D';
}

export interface JudgeSession {
  judge_code: string;
  judge_name?: string;
  pin: string;
  arena: 'A' | 'B' | 'C' | 'D';
  position: string;
}

export interface MediaSession {
  access_code: string;
  arena: 'A' | 'B' | 'C' | 'D';
}

export interface TDSession {
  name: string;
  judge_code?: string;
  pin?: string;
  arena?: 'A' | 'B' | 'C' | 'D' | 'ALL';
  loggedIn: boolean;
}

export type RoleSessionMap = {
  admin: AdminSession;
  operator: OperatorSession;
  juri: JudgeSession;
  media: MediaSession;
  td: TDSession;
};

const COOKIE_KEYS: Record<PortalRole, string> = {
  admin: 'admin_session',
  operator: 'operator_session',
  juri: 'judge_session',
  media: 'monitor_session',
  td: 'td_session',
};

const STORAGE_PREFIX = 'poomsae_session_';

// In-memory fallback in case both cookies and Web Storage are blocked in strict iframe contexts
const memorySessions: Partial<Record<PortalRole, unknown>> = {};
let memoryActiveRole: PortalRole | null = null;

function buildCookieAttributes(maxAge: number): string {
  const isHttps = typeof window !== 'undefined' && window.location.protocol === 'https:';
  if (isHttps) {
    return `path=/; max-age=${maxAge}; SameSite=None; Secure; Partitioned`;
  }
  return `path=/; max-age=${maxAge}; SameSite=Lax`;
}

function writeCookie(name: string, value: string, maxAge = 86400) {
  if (typeof document === 'undefined') return;
  try {
    document.cookie = `${name}=${encodeURIComponent(value)}; ${buildCookieAttributes(maxAge)}`;
  } catch {
    // Ignore cookie errors in restricted iframes
  }
}

function deleteCookie(name: string) {
  if (typeof document === 'undefined') return;
  try {
    document.cookie = `${name}=; path=/; expires=Thu, 01 Jan 1970 00:00:00 GMT`;
    document.cookie = `${name}=; path=/; expires=Thu, 01 Jan 1970 00:00:00 GMT; SameSite=None; Secure; Partitioned`;
  } catch {
    // Ignore cookie errors
  }
}

function readCookie(name: string): string | null {
  if (typeof document === 'undefined') return null;
  try {
    const pattern = new RegExp(`(?:^|;\\s*)${name}=([^;]+)`);
    const match = document.cookie.match(pattern);
    return match ? decodeURIComponent(match[1]) : null;
  } catch {
    return null;
  }
}

export function setRoleSession<R extends PortalRole>(role: R, data: RoleSessionMap[R]) {
  const serialized = JSON.stringify(data);
  const storageKey = `${STORAGE_PREFIX}${role}`;

  memorySessions[role] = data;
  memoryActiveRole = role;

  if (typeof window !== 'undefined') {
    try {
      window.localStorage.setItem(storageKey, serialized);
      window.localStorage.setItem(`${STORAGE_PREFIX}active_role`, role);
    } catch {
      // Fallback to sessionStorage
    }
    try {
      window.sessionStorage.setItem(storageKey, serialized);
      window.sessionStorage.setItem(`${STORAGE_PREFIX}active_role`, role);
    } catch {
      // Ignore storage errors
    }
  }

  writeCookie(COOKIE_KEYS[role], role === 'admin' ? 'true' : serialized);
  writeCookie('user_role', role);
}

export function getRoleSession<R extends PortalRole>(role: R): RoleSessionMap[R] | null {
  if (memorySessions[role]) {
    return memorySessions[role] as RoleSessionMap[R];
  }

  const storageKey = `${STORAGE_PREFIX}${role}`;

  if (typeof window !== 'undefined') {
    for (const store of [
      () => window.sessionStorage,
      () => window.localStorage,
    ]) {
      try {
        const raw = store().getItem(storageKey);
        if (raw) {
          const parsed = JSON.parse(raw) as RoleSessionMap[R];
          memorySessions[role] = parsed;
          return parsed;
        }
      } catch {
        // Ignore blocked storage
      }
    }
  }

  const cookieVal = readCookie(COOKIE_KEYS[role]);
  if (cookieVal) {
    if (role === 'admin' && cookieVal === 'true') {
      const parsed = { email: 'admin@pbti-poomsae.id', loggedIn: true } as RoleSessionMap[R];
      memorySessions[role] = parsed;
      return parsed;
    }
    try {
      const parsed = JSON.parse(cookieVal) as RoleSessionMap[R];
      memorySessions[role] = parsed;
      return parsed;
    } catch {
      return null;
    }
  }

  return null;
}

export function hasRoleAccess(requiredRole: PortalRole): boolean {
  if (getRoleSession(requiredRole) !== null) return true;
  if (requiredRole === 'td') {
    if (getRoleSession('admin') !== null) return true;
    const juriSession = getRoleSession('juri');
    if (juriSession && juriSession.position === 'cadangan') return true;
  }
  if (requiredRole !== 'admin' && getRoleSession('admin') !== null) return true;
  return false;
}

export function getActiveRole(): PortalRole | null {
  if (memoryActiveRole) return memoryActiveRole;

  if (typeof window !== 'undefined') {
    try {
      const stored =
        window.localStorage.getItem(`${STORAGE_PREFIX}active_role`) ||
        window.sessionStorage.getItem(`${STORAGE_PREFIX}active_role`);
      if (stored === 'admin' || stored === 'operator' || stored === 'juri' || stored === 'media' || stored === 'td') {
        memoryActiveRole = stored;
        return stored;
      }
    } catch {
      // Ignore storage errors
    }
  }

  const cookieRole = readCookie('user_role');
  if (cookieRole === 'admin' || cookieRole === 'operator' || cookieRole === 'juri' || cookieRole === 'media' || cookieRole === 'td') {
    memoryActiveRole = cookieRole;
    return cookieRole;
  }

  return null;
}

export function clearAllSessions() {
  const roles: PortalRole[] = ['admin', 'operator', 'juri', 'media', 'td'];
  memoryActiveRole = null;

  for (const role of roles) {
    delete memorySessions[role];
    deleteCookie(COOKIE_KEYS[role]);

    if (typeof window !== 'undefined') {
      try {
        window.localStorage.removeItem(`${STORAGE_PREFIX}${role}`);
      } catch {
        // Ignore
      }
      try {
        window.sessionStorage.removeItem(`${STORAGE_PREFIX}${role}`);
      } catch {
        // Ignore
      }
    }
  }

  deleteCookie('user_role');

  if (typeof window !== 'undefined') {
    try {
      window.localStorage.removeItem(`${STORAGE_PREFIX}active_role`);
    } catch {
      // Ignore
    }
    try {
      window.sessionStorage.removeItem(`${STORAGE_PREFIX}active_role`);
    } catch {
      // Ignore
    }
  }
}
