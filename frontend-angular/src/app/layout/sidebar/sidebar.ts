import { Component, inject } from '@angular/core';
import { RouterLink, RouterLinkActive } from '@angular/router';
import { AuthService } from '../../core/services/auth.service';

interface MenuItem {
  label: string;
  icon: string;
  route: string;
  roles?: string[];
}

const MENU_ITEMS: MenuItem[] = [
  { label: 'Dashboard', icon: '📊', route: '/dashboard' },
  { label: 'Employees', icon: '👥', route: '/employees', roles: ['hr', 'hr manager', 'manager', 'owner'] },
  { label: 'Attendance', icon: '🕒', route: '/attendance' },
  { label: 'Finance', icon: '💰', route: '/finance', roles: ['finance', 'accountant', 'chief accountant', 'cfo', 'hr', 'hr manager', 'owner'] },
  { label: 'Inventory', icon: '📦', route: '/inventory', roles: ['warehouse', 'warehouse manager', 'manager', 'hr', 'hr manager', 'owner'] }
];

@Component({
  selector: 'app-sidebar',
  standalone: true,
  imports: [RouterLink, RouterLinkActive],
  templateUrl: './sidebar.html',
  styleUrl: './sidebar.scss'
})
export class Sidebar {
  private readonly auth = inject(AuthService);

  get menuItems(): MenuItem[] {
    const role = (this.auth.getCurrentUser()?.role ?? '').trim().toLowerCase();
    return MENU_ITEMS.filter((item) => !item.roles || item.roles.includes(role));
  }
}
