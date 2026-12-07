// Central role routing rules for VALCO's unified sign-in.
// Roles are always sourced from the authenticated user's public.profiles record
// on the server (see /api/auth/me) — never from client input or storage.

export type UserRole = 'admin' | 'staff' | 'rider' | 'customer';

export const ALL_ROLES: UserRole[] = ['admin', 'staff', 'rider', 'customer'];

export function isUserRole(value: unknown): value is UserRole {
  return typeof value === 'string' && (ALL_ROLES as string[]).includes(value);
}

/**
 * The existing dashboard/landing route for each role.
 * - Admin and Staff share the existing operations console at /admin.
 * - Riders use the existing delivery portal at /rider.
 * - Customers land on the public storefront.
 */
export function getRoleHomePath(role: UserRole | null | undefined): string {
  switch (role) {
    case 'admin':
    case 'staff':
      return '/admin';
    case 'rider':
      return '/rider';
    default:
      return '/';
  }
}

/** Staff and admins share the operations console. */
export function canAccessAdminArea(role: UserRole | null | undefined): boolean {
  return role === 'admin' || role === 'staff';
}

/**
 * The rider portal is used by riders and, for operational coverage, by staff
 * and admins. Customers are never allowed in.
 */
export function canAccessRiderArea(role: UserRole | null | undefined): boolean {
  return role === 'admin' || role === 'staff' || role === 'rider';
}

/** Whether a role may open a given internal path. */
export function canAccessPath(role: UserRole | null | undefined, path: string): boolean {
  const clean = path.split('?')[0].split('#')[0];
  if (clean === '/admin' || clean.startsWith('/admin/')) {
    return canAccessAdminArea(role);
  }
  if (clean === '/rider' || clean.startsWith('/rider/')) {
    return canAccessRiderArea(role);
  }
  return true;
}

/**
 * Resolve where to send a user after sign-in. Honours a same-app `next`
 * parameter only when that role is allowed to open it; otherwise falls back to
 * the role's home. Never accepts absolute or protocol-relative URLs.
 */
export function resolvePostLoginPath(
  role: UserRole | null | undefined,
  next: string | null | undefined,
): string {
  const home = getRoleHomePath(role);
  if (!next) return home;
  if (!next.startsWith('/') || next.startsWith('//')) return home;
  if (next === '/login' || next.startsWith('/login?') || next.startsWith('/login/')) return home;
  return canAccessPath(role, next) ? next : home;
}
