import { RoleGuard } from '@/components/shared/role-guard';

export default function OperatorLayout({ children }: { children: React.ReactNode }) {
  return <RoleGuard requiredRole="operator">{children}</RoleGuard>;
}
