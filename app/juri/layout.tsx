import { RoleGuard } from '@/components/shared/role-guard';

export default function JuriLayout({
  children,
}: {
  children: React.ReactNode;
}) {
  return <RoleGuard requiredRole="juri">{children}</RoleGuard>;
}
