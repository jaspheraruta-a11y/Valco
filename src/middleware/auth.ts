import { Request, Response, NextFunction } from 'express';
import { getSupabaseAdmin, getSupabaseConfigStatus } from '../lib/supabase/server.ts';

export interface AuthRequest extends Request {
  user?: {
    id: string;
    email: string;
  };
  dbUser?: {
    id: string;
    uid: string;
    email: string;
    fullName: string | null;
    role: string;
  };
}

const INITIAL_ADMIN_EMAILS = new Set(['jaspheraruta@gmail.com']);

export const requireAuth = async (req: AuthRequest, res: Response, next: NextFunction) => {
  if (!getSupabaseConfigStatus().configured) {
    return res.status(503).json({
      error: 'Supabase is not configured yet. Add Supabase credentials in Settings -> Secrets.',
      code: 'SUPABASE_NOT_CONFIGURED',
    });
  }

  const authHeader = req.headers.authorization;
  if (!authHeader || !authHeader.startsWith('Bearer ')) {
    return res.status(401).json({ error: 'Unauthorized: Missing authentication token' });
  }

  const token = authHeader.split('Bearer ')[1];
  try {
    const supabase = getSupabaseAdmin();
    const { data, error } = await supabase.auth.getUser(token);
    if (error || !data.user) {
      return res.status(401).json({ error: 'Unauthorized: Invalid or expired Supabase session' });
    }

    const authUser = data.user;
    const email = (authUser.email || '').toLowerCase();
    const fullName =
      (authUser.user_metadata?.full_name as string | undefined) || email.split('@')[0];

    // Fetch or create matching profile in public.profiles
    let { data: profile } = await supabase
      .from('profiles')
      .select('*')
      .eq('id', authUser.id)
      .maybeSingle();

    if (!profile) {
      const { count: adminCount } = await supabase
        .from('profiles')
        .select('*', { count: 'exact', head: true })
        .eq('role', 'admin');

      const role =
        INITIAL_ADMIN_EMAILS.has(email) || (adminCount ?? 0) === 0 ? 'admin' : 'customer';

      const { data: created, error: insErr } = await supabase
        .from('profiles')
        .upsert(
          {
            id: authUser.id,
            email,
            full_name: fullName,
            role,
          },
          { onConflict: 'id' },
        )
        .select()
        .single();

      if (insErr) throw insErr;
      profile = created;
    } else if (INITIAL_ADMIN_EMAILS.has(email) && profile.role !== 'admin') {
      const { data: promoted } = await supabase
        .from('profiles')
        .update({ role: 'admin', updated_at: new Date().toISOString() })
        .eq('id', authUser.id)
        .select()
        .single();
      if (promoted) profile = promoted;
    }

    const metadataRole =
      typeof authUser.user_metadata?.valco_role === 'string'
        ? authUser.user_metadata.valco_role.toLowerCase()
        : null;
    const effectiveRole =
      profile.role === 'admin' || profile.role === 'staff' || profile.role === 'rider'
        ? profile.role
        : metadataRole === 'rider'
          ? 'rider'
          : profile.role;

    req.user = { id: authUser.id, email };
    req.dbUser = {
      id: profile.id,
      uid: profile.id,
      email: profile.email,
      fullName: profile.full_name,
      role: effectiveRole,
    };
    next();
  } catch (err) {
    console.error('Supabase JWT verification failed:', err);
    return res.status(401).json({ error: 'Unauthorized: Could not verify session' });
  }
};

export const requireAdmin = async (req: AuthRequest, res: Response, next: NextFunction) => {
  await requireAuth(req, res, () => {
    const role = req.dbUser?.role;
    if (role !== 'admin' && role !== 'staff') {
      return res.status(403).json({ error: 'Forbidden: Staff or admin access required' });
    }
    next();
  });
};

export const requireAdminOnly = async (req: AuthRequest, res: Response, next: NextFunction) => {
  await requireAuth(req, res, () => {
    if (req.dbUser?.role !== 'admin') {
      return res.status(403).json({ error: 'Forbidden: Administrator privileges required' });
    }
    next();
  });
};

export const requireRider = async (req: AuthRequest, res: Response, next: NextFunction) => {
  await requireAuth(req, res, () => {
    const role = req.dbUser?.role;
    if (role !== 'rider' && role !== 'staff' && role !== 'admin') {
      return res.status(403).json({ error: 'Forbidden: Rider access required' });
    }
    next();
  });
};
