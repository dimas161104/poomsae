'use client';

import React, { useEffect, useSyncExternalStore } from 'react';
import { useRouter } from 'next/navigation';
import { hasRoleAccess, PortalRole } from '@/lib/session';

interface RoleGuardProps {
  requiredRole: PortalRole;
  children: React.ReactNode;
}

const emptySubscribe = () => () => {};

export function RoleGuard({ requiredRole, children }: RoleGuardProps) {
  const router = useRouter();
  const isClient = useSyncExternalStore(
    emptySubscribe,
    () => true,
    () => false
  );
  const authorized = isClient && hasRoleAccess(requiredRole);

  useEffect(() => {
    if (isClient && !authorized) {
      const tabParam = requiredRole === 'media' ? 'monitor' : requiredRole;
      router.replace(`/login?role=${tabParam}`);
    }
  }, [isClient, authorized, requiredRole, router]);

  if (!authorized) {
    return (
      <div className="min-h-screen bg-[#F7F7FB] flex items-center justify-center p-6">
        <div className="flex flex-col items-center gap-3 text-center">
          <div className="w-10 h-10 rounded-full border-4 border-gray-200 border-t-[#C8102E] animate-spin" />
          <p className="text-xs font-bold text-gray-500">Memverifikasi sesi akses...</p>
        </div>
      </div>
    );
  }

  return <>{children}</>;
}
