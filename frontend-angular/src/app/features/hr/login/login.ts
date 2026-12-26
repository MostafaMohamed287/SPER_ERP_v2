import { Component, ChangeDetectorRef, ViewEncapsulation, inject } from '@angular/core';
import { CommonModule } from '@angular/common';
import { FormsModule } from '@angular/forms';
import { Router } from '@angular/router';
import { AuthService } from '../../../core/services/auth.service';

@Component({
  selector: 'app-login',
  standalone: true,
  imports: [CommonModule, FormsModule],
  templateUrl: './login.html',
  styleUrl: './login.scss',
  encapsulation: ViewEncapsulation.None
})
export class LoginComponent {
  username = '';
  password = '';
  loading = false;
  errorMessage = '';

  private readonly authService = inject(AuthService);

  constructor(
    private router: Router,
    private cdr: ChangeDetectorRef
  ) {}

  async onLogin() {
    if (!this.username.trim() || !this.password) {
      this.errorMessage = 'Please enter both username and password.';
      return;
    }

    this.loading = true;
    this.errorMessage = '';
    this.cdr.detectChanges();

    try {
      await this.authService.login(this.username.trim(), this.password);
      await this.router.navigate(['/dashboard']);
    } catch (err: unknown) {
      this.errorMessage = err instanceof Error ? err.message : 'Unable to sign in. Please try again.';
    } finally {
      this.loading = false;
      this.cdr.detectChanges();
    }
  }
}
