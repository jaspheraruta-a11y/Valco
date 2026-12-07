import React from 'react';
import { Navigate, useLocation } from 'react-router-dom';
import { Loader2, ShieldAlert } from 'lucide-react';
import { useAuth } from '../../providers/AuthProvider';
import { getRoleHomePath, type UserRole } from '../../lib/roles';
import { Button } from '../ui/primitives';

interface RequireRoleProps {
  /** Roles allowed to render the protected area. */
  allow: UserRole[];
  children: React.ReactNode;
}

function FullScreenMessage({
  title,
  description,
  children,
}: {
  title: string;
  description: React.ReactNode;
  children?: React.ReactNode;
}) {
  return (
    <div className="min-h-[100dvh] bg-[#FAF6F0] flex items-center justify-center p-4">
      <div className="w-full max-w-md bg-white border border-[#E8DDD0] rounded-2xl p-6 sm:p-8 text-center space-y-4">
        <ShieldAlert className="w-10 h-10 text-[#A63A2B] mx-auto" />
        <h1 className="font-serif text-2xl font-semibold text-[#3D2817]">{title}</h1>
        <div className="text-sm text-[#82776D] leading-relaxed">{description}</div>
        {children && <div className="flex flex-wrap justify-center gap-3 pt-2">{children}</div>}
      </div>
    </div>
  );
}

/**
 * Client-side role gate. This is a UX guard only — every API endpoint also
 * enforces the role server-side from public.profiles.
 *
 * - Waits for the profile lookup so dashboard content never flashes early.
 * - Sends anonymous visitors to the unified /login page with a return path.
 * - Sends signed-in users who lack the required role to their own dashboard.
 */
export function RequireRole({ allow, children }: RequireRoleProps) {
  const { user, profile, loading, logout } = useAuth();
  const location = useLocation();

  if (loading) {
    return (
      <div className="min-h-[100dvh] bg-[#FAF6F0] flex items-center justify-center p-6">
        <p className="inline-flex items-center gap-2 text-sm text-[#82776D]">
          <Loader2 className="w-4 h-4 animate-spin" />
          Verifying your session…
        </p>
      </div>
    );
  }

  if (!user) {
    const next = `${location.pathname}${location.search}`;
    return <Navigate to={`/login?next=${encodeURIComponent(next)}`} replace />;
  }

  if (!profile) {
    return (
      <FullScreenMessage
        title="We couldn't verify your account"
        description="Your session is active, but your VALCO profile could not be loaded. Please retry, or sign out and sign in again."
      >
        <Button onClick={() => window.location.reload()}>Retry</Button>
        <Button
          variant="outline"
          onClick={() => {
            void logout();
          }}
        >
          Sign Out
        </Button>
      </FullScreenMessage>
    );
  }

  if (!allow.includes(profile.role)) {
    return <Navigate to={getRoleHomePath(profile.role)} replace />;
  }

  return <>{children}</>;
}
