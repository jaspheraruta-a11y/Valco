import React, { useCallback, useEffect, useMemo, useState } from 'react';
import { Link } from 'react-router-dom';
import {
  Bike,
  Check,
  Copy,
  ExternalLink,
  Eye,
  EyeOff,
  KeyRound,
  Search,
  ShieldAlert,
  Trash2,
  UserPlus,
  Wand2,
} from 'lucide-react';
import { toast } from 'sonner';
import { useAuth } from '../../providers/AuthProvider';
import { apiRequest } from '../../lib/api';
import type { TeamMemberRecord } from '../../types/cafe';
import { Button, FieldLabel, Input, Modal, Select } from '../../components/ui/primitives';

const ROLE_FILTERS = ['all', 'staff', 'rider', 'admin', 'customer'] as const;

function generateTemporaryPassword(): string {
  const chars = 'ABCDEFGHJKLMNPQRSTUVWXYZabcdefghjkmnpqrstuvwxyz23456789';
  const arr = new Uint32Array(10);
  crypto.getRandomValues(arr);
  return Array.from(arr, (n) => chars[n % chars.length]).join('');
}

export function AdminUsersPage() {
  const { profile, getFreshToken } = useAuth();
  const isAdmin = profile?.role === 'admin';

  const [users, setUsers] = useState<TeamMemberRecord[]>([]);
  const [loading, setLoading] = useState(true);
  const [roleFilter, setRoleFilter] = useState<string>('all');
  const [search, setSearch] = useState('');
  const [updatingId, setUpdatingId] = useState<string | null>(null);

  // Create Staff / Rider account form
  const [newRole, setNewRole] = useState<'staff' | 'rider' | 'admin'>('staff');
  const [fullName, setFullName] = useState('');
  const [email, setEmail] = useState('');
  const [password, setPassword] = useState('');
  const [showPassword, setShowPassword] = useState(false);
  const [creating, setCreating] = useState(false);
  const [createdCredentials, setCreatedCredentials] = useState<{
    fullName: string;
    email: string;
    password: string;
    role: 'staff' | 'rider' | 'admin';
  } | null>(null);
  const [copiedCreds, setCopiedCreds] = useState(false);

  // Reset password modal
  const [resetTarget, setResetTarget] = useState<TeamMemberRecord | null>(null);
  const [resetPassword, setResetPassword] = useState('');
  const [resetting, setResetting] = useState(false);

  // Delete confirmation modal
  const [deleteTarget, setDeleteTarget] = useState<TeamMemberRecord | null>(null);
  const [deleting, setDeleting] = useState(false);

  const load = useCallback(async () => {
    if (!isAdmin) {
      setLoading(false);
      return;
    }
    try {
      const token = await getFreshToken();
      const res = await apiRequest<{ users: TeamMemberRecord[] }>('/api/admin/users', { token });
      setUsers(res.users || []);
    } catch (err: any) {
      toast.error(err?.message || 'Failed to load user accounts.');
    } finally {
      setLoading(false);
    }
  }, [getFreshToken, isAdmin]);

  useEffect(() => {
    void load();
  }, [load]);

  const counts = useMemo(
    () => ({
      staff: users.filter((u) => u.role === 'staff').length,
      rider: users.filter((u) => u.role === 'rider').length,
      admin: users.filter((u) => u.role === 'admin').length,
      customer: users.filter((u) => u.role === 'customer').length,
    }),
    [users],
  );

  const filtered = useMemo(() => {
    const q = search.trim().toLowerCase();
    return users.filter((u) => {
      if (roleFilter !== 'all' && u.role !== roleFilter) return false;
      if (!q) return true;
      return (
        (u.fullName || '').toLowerCase().includes(q) ||
        u.email.toLowerCase().includes(q) ||
        u.role.toLowerCase().includes(q)
      );
    });
  }, [users, roleFilter, search]);

  const handleCreateUser = async (e: React.FormEvent) => {
    e.preventDefault();
    setCreating(true);
    setCreatedCredentials(null);
    try {
      const token = await getFreshToken();
      const trimmedName = fullName.trim();
      const trimmedEmail = email.trim().toLowerCase();
      await apiRequest('/api/admin/users', {
        method: 'POST',
        token,
        body: {
          fullName: trimmedName,
          email: trimmedEmail,
          password,
          role: newRole,
        },
      });
      toast.success(
        `${newRole === 'rider' ? 'Rider' : newRole === 'staff' ? 'Staff' : 'Admin'} account created!`,
      );
      setCreatedCredentials({
        fullName: trimmedName,
        email: trimmedEmail,
        password,
        role: newRole,
      });
      setFullName('');
      setEmail('');
      setPassword('');
      await load();
    } catch (err: any) {
      toast.error(err?.message || 'Could not create user account.');
    } finally {
      setCreating(false);
    }
  };

  const handleCopyCredentials = async () => {
    if (!createdCredentials) return;
    const portalPath = createdCredentials.role === 'rider' ? '/rider' : '/admin';
    const portalUrl = `${window.location.origin}${portalPath}`;
    const text = `VALCO Cafe ${createdCredentials.role.toUpperCase()} Login\nName: ${createdCredentials.fullName}\nPortal: ${portalUrl}\nEmail: ${createdCredentials.email}\nPassword: ${createdCredentials.password}`;
    try {
      await navigator.clipboard.writeText(text);
      setCopiedCreds(true);
      toast.success('Login details copied to clipboard');
      window.setTimeout(() => setCopiedCreds(false), 2000);
    } catch {
      toast.info('Copy the email and password shown above.');
    }
  };

  const handleRoleChange = async (userId: string, nextRole: string) => {
    setUpdatingId(userId);
    try {
      const token = await getFreshToken();
      await apiRequest(`/api/admin/users/${userId}/role`, {
        method: 'PATCH',
        token,
        body: { role: nextRole },
      });
      toast.success(`Account role updated to ${nextRole}`);
      await load();
    } catch (err: any) {
      toast.error(err?.message || 'Could not update role.');
    } finally {
      setUpdatingId(null);
    }
  };

  const handleResetPassword = async (e: React.FormEvent) => {
    e.preventDefault();
    if (!resetTarget) return;
    setResetting(true);
    try {
      const token = await getFreshToken();
      await apiRequest(`/api/admin/users/${resetTarget.id}/password`, {
        method: 'PATCH',
        token,
        body: { password: resetPassword },
      });
      toast.success(`Password updated for ${resetTarget.fullName || resetTarget.email}`);
      setResetTarget(null);
      setResetPassword('');
    } catch (err: any) {
      toast.error(err?.message || 'Could not reset password.');
    } finally {
      setResetting(false);
    }
  };

  const handleDeleteUser = async () => {
    if (!deleteTarget) return;
    setDeleting(true);
    try {
      const token = await getFreshToken();
      await apiRequest(`/api/admin/users/${deleteTarget.id}`, {
        method: 'DELETE',
        token,
      });
      toast.success(`Removed account ${deleteTarget.email}`);
      setDeleteTarget(null);
      await load();
    } catch (err: any) {
      toast.error(err?.message || 'Could not remove account.');
    } finally {
      setDeleting(false);
    }
  };

  if (!isAdmin) {
    return (
      <div className="bg-white border border-[#E8DDD0] rounded-2xl p-6 sm:p-10 text-center max-w-lg mx-auto space-y-3">
        <ShieldAlert className="w-10 h-10 text-[#A63A2B] mx-auto" />
        <h1 className="font-serif text-2xl font-semibold text-[#3D2817]">
          Administrator Access Required
        </h1>
        <p className="text-sm text-[#82776D]">
          Only VALCO Cafe administrators can create and manage staff or rider user accounts.
        </p>
      </div>
    );
  }

  return (
    <div className="space-y-6">
      <div className="flex flex-wrap items-start justify-between gap-4">
        <div className="min-w-0">
          <h1 className="font-serif text-fluid-page font-semibold text-[#3D2817]">Users</h1>
          <p className="text-sm text-[#82776D] mt-1">
            Create login accounts for cafe staff and delivery riders, assign roles, and reset
            passwords.
          </p>
        </div>
        <Link
          to="/rider"
          className="inline-flex items-center justify-center gap-1.5 min-h-[44px] sm:min-h-0 sm:h-10 px-4 rounded-lg border border-[#E8DDD0] bg-white text-xs font-medium text-[#3D2817] hover:bg-[#FAF6F0] whitespace-nowrap shrink-0 w-full sm:w-auto"
        >
          <Bike className="w-4 h-4 text-[#C98A3E]" />
          <span>Open Rider Portal</span>
          <ExternalLink className="w-3.5 h-3.5" />
        </Link>
      </div>

      {/* Create Staff or Rider Account Card */}
      <section className="bg-white border border-[#E8DDD0] rounded-2xl p-4 sm:p-6 space-y-5">
        <div className="flex flex-col sm:flex-row sm:items-center justify-between gap-3">
          <div className="min-w-0">
            <h2 className="font-serif text-xl font-semibold text-[#3D2817]">
              Create Staff or Rider Account
            </h2>
            <p className="text-xs text-[#82776D] mt-0.5">
              Accounts are activated right away — no email confirmation required before first sign
              in.
            </p>
          </div>

          <div className="grid grid-cols-3 sm:inline-flex items-center gap-1 bg-[#EFE7DC] p-1 rounded-xl w-full sm:w-auto shrink-0">
            {(
              [
                { id: 'staff', label: 'Cafe Staff', shortLabel: 'Staff' },
                { id: 'rider', label: 'Delivery Rider', shortLabel: 'Rider' },
                { id: 'admin', label: 'Admin', shortLabel: 'Admin' },
              ] as const
            ).map((opt) => (
              <button
                key={opt.id}
                type="button"
                onClick={() => setNewRole(opt.id)}
                className={`min-h-[38px] sm:min-h-0 px-2 sm:px-3.5 py-1.5 rounded-lg text-xs font-medium whitespace-nowrap transition-colors ${
                  newRole === opt.id
                    ? 'bg-[#3D2817] text-[#FAF6F0]'
                    : 'text-[#30251D]/75 hover:text-[#3D2817]'
                }`}
              >
                <span className="sm:hidden">{opt.shortLabel}</span>
                <span className="hidden sm:inline">{opt.label}</span>
              </button>
            ))}
          </div>
        </div>

        <form onSubmit={handleCreateUser} className="grid grid-cols-1 md:grid-cols-12 gap-4 items-end">
          <div className="md:col-span-3">
            <FieldLabel required htmlFor="create-user-name">
              Full Name
            </FieldLabel>
            <Input
              id="create-user-name"
              required
              placeholder={newRole === 'rider' ? 'Marco Santos' : 'Ana Reyes'}
              value={fullName}
              onChange={(e) => setFullName(e.target.value)}
            />
          </div>

          <div className="md:col-span-4">
            <FieldLabel required htmlFor="create-user-email">
              Email Address
            </FieldLabel>
            <Input
              id="create-user-email"
              type="email"
              required
              placeholder={
                newRole === 'rider' ? 'rider@valcocafe.ph' : 'staff@valcocafe.ph'
              }
              value={email}
              onChange={(e) => setEmail(e.target.value)}
            />
          </div>

          <div className="md:col-span-3">
            <div className="flex items-center justify-between mb-1.5">
              <label
                htmlFor="create-user-password"
                className="text-xs font-medium text-[#3D2817]"
              >
                Password <span className="text-[#A63A2B]">*</span>
              </label>
              <button
                type="button"
                onClick={() => {
                  setPassword(generateTemporaryPassword());
                  setShowPassword(true);
                }}
                className="inline-flex items-center gap-1 text-[11px] font-medium text-[#C98A3E] hover:text-[#3D2817]"
              >
                <Wand2 className="w-3 h-3" />
                <span>Generate</span>
              </button>
            </div>
            <div className="relative">
              <Input
                id="create-user-password"
                type={showPassword ? 'text' : 'password'}
                minLength={6}
                required
                placeholder="Min. 6 characters"
                value={password}
                onChange={(e) => setPassword(e.target.value)}
                className="pr-10 font-mono text-xs"
              />
              <button
                type="button"
                onClick={() => setShowPassword((v) => !v)}
                aria-label={showPassword ? 'Hide password' : 'Show password'}
                className="absolute right-2.5 top-1/2 -translate-y-1/2 text-[#82776D] hover:text-[#3D2817]"
              >
                {showPassword ? <EyeOff className="w-4 h-4" /> : <Eye className="w-4 h-4" />}
              </button>
            </div>
          </div>

          <div className="md:col-span-2">
            <Button type="submit" className="w-full h-11" disabled={creating}>
              <UserPlus className="w-4 h-4" />
              <span>
                {creating
                  ? 'Creating…'
                  : newRole === 'rider'
                    ? 'Create Rider'
                    : newRole === 'staff'
                      ? 'Create Staff'
                      : 'Create Admin'}
              </span>
            </Button>
          </div>
        </form>

        <p className="text-xs text-[#82776D]">
          {newRole === 'rider'
            ? 'Riders sign in at /rider to claim deliveries, follow pinned drop-off maps, and mark orders delivered.'
            : newRole === 'staff'
              ? 'Staff sign in at /admin to manage incoming orders, payments, reservations, platters, and menu availability (cannot access the Users tab).'
              : 'Administrators have full access to /admin including creating and managing user accounts.'}
        </p>

        {createdCredentials && (
          <div className="p-4 rounded-xl bg-[#FAF6F0] border border-[#5B7A43]/40 flex flex-col sm:flex-row sm:items-center justify-between gap-3">
            <div className="space-y-1 text-xs min-w-0">
              <p className="font-semibold text-[#3D2817]">
                Account created for {createdCredentials.fullName} ({createdCredentials.role})
              </p>
              <p className="text-[#30251D] font-mono break-all">
                Email: {createdCredentials.email} · Password: {createdCredentials.password} · Portal:{' '}
                {createdCredentials.role === 'rider' ? '/rider' : '/admin'}
              </p>
            </div>
            <Button
              size="sm"
              variant="outline"
              onClick={() => void handleCopyCredentials()}
              className="w-full sm:w-auto shrink-0"
            >
              {copiedCreds ? <Check className="w-3.5 h-3.5 text-[#5B7A43]" /> : <Copy className="w-3.5 h-3.5" />}
              <span>{copiedCreds ? 'Copied' : 'Copy Login Details'}</span>
            </Button>
          </div>
        )}
      </section>

      {/* Role Summary Strip */}
      <div className="grid grid-cols-2 lg:grid-cols-4 gap-3 sm:gap-4">
        {[
          { label: 'Cafe Staff', value: counts.staff },
          { label: 'Delivery Riders', value: counts.rider },
          { label: 'Administrators', value: counts.admin },
          { label: 'Registered Customers', value: counts.customer },
        ].map((stat) => (
          <div key={stat.label} className="bg-white border border-[#E8DDD0] rounded-xl p-3.5 sm:p-4 min-w-0">
            <p className="text-xs text-[#82776D]">{stat.label}</p>
            <p className="font-mono text-xl sm:text-2xl font-bold text-[#3D2817] tabular-nums mt-1">
              {stat.value}
            </p>
          </div>
        ))}
      </div>

      {/* Filter & Search Bar */}
      <div className="flex flex-col sm:flex-row sm:items-center justify-between gap-3">
        <div className="flex flex-wrap items-center gap-1 bg-[#EFE7DC] p-1 rounded-xl">
          {ROLE_FILTERS.map((rf) => {
            const count = rf === 'all' ? users.length : counts[rf];
            return (
              <button
                key={rf}
                type="button"
                onClick={() => setRoleFilter(rf)}
                className={`min-h-[36px] px-3 py-1.5 rounded-lg text-xs font-medium capitalize whitespace-nowrap transition-colors ${
                  roleFilter === rf
                    ? 'bg-white text-[#3D2817] shadow-sm'
                    : 'text-[#30251D]/75 hover:text-[#3D2817]'
                }`}
              >
                {rf === 'all' ? 'All Users' : rf === 'staff' ? 'Staff' : `${rf}s`}{' '}
                <span className="font-mono opacity-70">({count})</span>
              </button>
            );
          })}
        </div>

        <div className="relative w-full sm:w-64 shrink-0">
          <Search className="w-4 h-4 text-[#82776D] absolute left-3 top-1/2 -translate-y-1/2" />
          <Input
            value={search}
            onChange={(e) => setSearch(e.target.value)}
            placeholder="Search name or email…"
            className="pl-9 h-10 sm:h-9 text-xs"
          />
        </div>
      </div>

      {/* Users Table */}
      <div className="bg-white border border-[#E8DDD0] rounded-xl overflow-hidden">
        {loading ? (
          <div className="p-8 text-center text-sm text-[#82776D]">Loading users…</div>
        ) : filtered.length === 0 ? (
          <div className="p-10 text-center text-sm text-[#82776D]">
            No user accounts match your current filter.
          </div>
        ) : (
          <>
            {/* Mobile stacked user cards */}
            <div className="md:hidden divide-y divide-[#E8DDD0]">
              {filtered.map((member) => {
                const isSelf = member.id === profile?.id;
                return (
                  <div key={member.id} className="p-4 space-y-3">
                    <div className="min-w-0">
                      <p className="font-medium text-sm text-[#3D2817]">
                        {member.fullName || member.email.split('@')[0]}
                        {isSelf && (
                          <span className="text-xs font-normal text-[#82776D] ml-1.5">(You)</span>
                        )}
                      </p>
                      <p className="text-xs font-mono text-[#82776D] break-all mt-0.5">
                        {member.email}
                      </p>
                    </div>

                    <div className="flex flex-wrap items-center justify-between gap-2 text-xs text-[#82776D]">
                      <span>
                        {member.role === 'rider' ? (
                          <span className="font-mono tabular-nums">
                            /rider · {member.activeDeliveries || 0} active ·{' '}
                            {member.completedDeliveries || 0} delivered
                          </span>
                        ) : member.role === 'staff' || member.role === 'admin' ? (
                          <span className="font-mono">/admin</span>
                        ) : (
                          <span>Storefront</span>
                        )}
                      </span>
                      <span className="font-mono tabular-nums">
                        {new Date(member.createdAt).toLocaleDateString('en-PH', {
                          timeZone: 'Asia/Manila',
                          month: 'short',
                          day: 'numeric',
                          year: 'numeric',
                        })}
                      </span>
                    </div>

                    <div className="flex flex-wrap items-center gap-2 pt-2 border-t border-[#E8DDD0]/70">
                      <Select
                        aria-label={`Change role for ${member.email}`}
                        value={member.role}
                        disabled={isSelf || updatingId === member.id}
                        onChange={(e) => void handleRoleChange(member.id, e.target.value)}
                        className="h-10 text-xs flex-1 min-w-[120px]"
                      >
                        <option value="staff">Staff</option>
                        <option value="rider">Rider</option>
                        <option value="admin">Admin</option>
                        <option value="customer">Customer</option>
                      </Select>
                      <button
                        type="button"
                        onClick={() => {
                          setResetTarget(member);
                          setResetPassword('');
                        }}
                        title="Reset password"
                        className="inline-flex items-center justify-center gap-1.5 h-10 px-3 rounded-lg border border-[#E8DDD0] text-xs font-medium text-[#3D2817] hover:bg-[#FAF6F0]"
                      >
                        <KeyRound className="w-3.5 h-3.5 text-[#C98A3E]" />
                        <span>Password</span>
                      </button>
                      {!isSelf && (
                        <button
                          type="button"
                          onClick={() => setDeleteTarget(member)}
                          title="Remove account"
                          className="inline-flex items-center justify-center h-10 w-10 rounded-lg border border-[#E8DDD0] text-[#A63A2B] hover:bg-[#A63A2B]/10 shrink-0"
                          aria-label={`Remove ${member.email}`}
                        >
                          <Trash2 className="w-4 h-4" />
                        </button>
                      )}
                    </div>
                  </div>
                );
              })}
            </div>

            {/* Desktop table */}
            <div className="hidden md:block overflow-x-auto">
              <table className="w-full text-sm text-left min-w-[680px]">
                <thead>
                  <tr className="border-b border-[#E8DDD0] bg-[#FAF6F0] text-xs text-[#82776D]">
                    <th className="py-3 px-4 font-medium">Name &amp; Email</th>
                    <th className="py-3 px-4 font-medium">Role</th>
                    <th className="py-3 px-4 font-medium">Portal / Activity</th>
                    <th className="py-3 px-4 font-medium">Created</th>
                    <th className="py-3 px-4 font-medium text-right">Actions</th>
                  </tr>
                </thead>
                <tbody className="divide-y divide-[#E8DDD0]">
                  {filtered.map((member) => {
                    const isSelf = member.id === profile?.id;
                    return (
                      <tr key={member.id} className="hover:bg-[#FAF6F0]/60">
                        <td className="py-3.5 px-4">
                          <p className="font-medium text-[#3D2817]">
                            {member.fullName || member.email.split('@')[0]}
                            {isSelf && (
                              <span className="text-xs font-normal text-[#82776D] ml-1.5">(You)</span>
                            )}
                          </p>
                          <p className="text-xs font-mono text-[#82776D]">{member.email}</p>
                        </td>
                        <td className="py-3.5 px-4">
                          <Select
                            aria-label={`Change role for ${member.email}`}
                            value={member.role}
                            disabled={isSelf || updatingId === member.id}
                            onChange={(e) => void handleRoleChange(member.id, e.target.value)}
                            className="h-9 text-xs w-36"
                          >
                            <option value="staff">Staff</option>
                            <option value="rider">Rider</option>
                            <option value="admin">Admin</option>
                            <option value="customer">Customer</option>
                          </Select>
                        </td>
                        <td className="py-3.5 px-4 text-xs text-[#82776D]">
                          {member.role === 'rider' ? (
                            <span className="font-mono tabular-nums">
                              /rider · {member.activeDeliveries || 0} active ·{' '}
                              {member.completedDeliveries || 0} delivered
                            </span>
                          ) : member.role === 'staff' || member.role === 'admin' ? (
                            <span className="font-mono">/admin</span>
                          ) : (
                            <span>Storefront</span>
                          )}
                        </td>
                        <td className="py-3.5 px-4 text-xs text-[#82776D] font-mono tabular-nums">
                          {new Date(member.createdAt).toLocaleDateString('en-PH', {
                            timeZone: 'Asia/Manila',
                            month: 'short',
                            day: 'numeric',
                            year: 'numeric',
                          })}
                        </td>
                        <td className="py-3.5 px-4">
                          <div className="flex items-center justify-end gap-2">
                            <button
                              type="button"
                              onClick={() => {
                                setResetTarget(member);
                                setResetPassword('');
                              }}
                              title="Reset password"
                              className="inline-flex items-center gap-1 h-8 px-2.5 rounded-lg border border-[#E8DDD0] text-xs font-medium text-[#3D2817] hover:bg-[#FAF6F0]"
                            >
                              <KeyRound className="w-3.5 h-3.5 text-[#C98A3E]" />
                              <span>Password</span>
                            </button>
                            {!isSelf && (
                              <button
                                type="button"
                                onClick={() => setDeleteTarget(member)}
                                title="Remove account"
                                className="inline-flex items-center justify-center h-8 w-8 rounded-lg border border-[#E8DDD0] text-[#A63A2B] hover:bg-[#A63A2B]/10"
                                aria-label={`Remove ${member.email}`}
                              >
                                <Trash2 className="w-3.5 h-3.5" />
                              </button>
                            )}
                          </div>
                        </td>
                      </tr>
                    );
                  })}
                </tbody>
              </table>
            </div>
          </>
        )}
      </div>

      {/* Reset Password Modal */}
      <Modal
        open={Boolean(resetTarget)}
        onClose={() => setResetTarget(null)}
        title="Reset Account Password"
        subtitle={resetTarget ? `${resetTarget.fullName || resetTarget.email} (${resetTarget.email})` : ''}
      >
        <form onSubmit={handleResetPassword} className="p-4 sm:p-5 space-y-4">
          <div>
            <div className="flex items-center justify-between mb-1.5">
              <label htmlFor="reset-pass" className="text-xs font-medium text-[#3D2817]">
                New Password <span className="text-[#A63A2B]">*</span>
              </label>
              <button
                type="button"
                onClick={() => setResetPassword(generateTemporaryPassword())}
                className="inline-flex items-center gap-1 text-[11px] font-medium text-[#C98A3E] hover:text-[#3D2817]"
              >
                <Wand2 className="w-3 h-3" />
                <span>Generate</span>
              </button>
            </div>
            <Input
              id="reset-pass"
              type="text"
              minLength={6}
              required
              placeholder="Enter new password (min. 6 chars)"
              value={resetPassword}
              onChange={(e) => setResetPassword(e.target.value)}
              className="font-mono text-xs"
            />
          </div>
          <div className="flex flex-col-reverse sm:flex-row sm:justify-end gap-2 pt-2">
            <Button
              type="button"
              variant="outline"
              onClick={() => setResetTarget(null)}
              className="w-full sm:w-auto"
            >
              Cancel
            </Button>
            <Button type="submit" disabled={resetting} className="w-full sm:w-auto">
              {resetting ? 'Updating…' : 'Update Password'}
            </Button>
          </div>
        </form>
      </Modal>

      {/* Delete Account Modal */}
      <Modal
        open={Boolean(deleteTarget)}
        onClose={() => setDeleteTarget(null)}
        title="Remove User Account"
        subtitle={deleteTarget ? deleteTarget.email : ''}
      >
        <div className="p-4 sm:p-5 space-y-4">
          <p className="text-sm text-[#30251D]">
            Are you sure you want to permanently remove{' '}
            <strong className="break-all">{deleteTarget?.fullName || deleteTarget?.email}</strong>? They will no longer be
            able to sign in to VALCO Cafe.
          </p>
          <div className="flex flex-col-reverse sm:flex-row sm:justify-end gap-2 pt-2">
            <Button
              type="button"
              variant="outline"
              onClick={() => setDeleteTarget(null)}
              className="w-full sm:w-auto"
            >
              Cancel
            </Button>
            <Button
              type="button"
              disabled={deleting}
              onClick={() => void handleDeleteUser()}
              className="bg-[#A63A2B] hover:bg-[#8E3023] text-white w-full sm:w-auto"
            >
              {deleting ? 'Removing…' : 'Remove Account'}
            </Button>
          </div>
        </div>
      </Modal>
    </div>
  );
}
