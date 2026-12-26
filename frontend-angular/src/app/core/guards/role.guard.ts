import { CanActivateFn, Router } from '@angular/router';
import { inject } from '@angular/core';
import { AuthService } from '../services/auth.service';

const ROLE_ALIASES: Record<string, string[]> = {
  hr: ['hr', 'hr manager', 'owner'],
  manager: [
    'manager', 'hall manager', 'quality manager', 'warehouse manager',
    'maintenance manager', 'procurement manager', 'purchasing manager',
    'engineering manager', 'sales manager', 'planning manager', 'owner'
  ],
  finance: ['finance', 'accountant', 'chief accountant', 'cfo', 'owner'],
  warehouse: ['warehouse', 'warehouse manager', 'inventory_manager', 'owner']
};

export const roleGuard: CanActivateFn = (route) => {
  const auth = inject(AuthService);
  const router = inject(Router);
  const role = (auth.getCurrentUser()?.role ?? '').trim().toLowerCase();
  const allowedRoles = (route.data['roles'] as string[] | undefined) ?? [];

  const allowed = allowedRoles.some((expected) => {
    const normalized = expected.trim().toLowerCase();
    return role === normalized || (ROLE_ALIASES[normalized] ?? []).includes(role);
  });

  return allowed ? true : router.createUrlTree(['/dashboard']);
};
