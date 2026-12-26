import { Component, OnInit } from '@angular/core';
import { CommonModule } from '@angular/common';
import { FormsModule, ReactiveFormsModule, FormBuilder, FormGroup, Validators } from '@angular/forms';
import { Router, ActivatedRoute, RouterModule } from '@angular/router';
import { Observable } from 'rxjs';
import { EmployeeService } from '../../../core/services/employee';

@Component({
  selector: 'app-employee-form',
  standalone: true,
  imports: [CommonModule, FormsModule, ReactiveFormsModule, RouterModule],
  templateUrl: './employee-form.html',
  styleUrl: './employee-form.scss'
})
export class EmployeeFormComponent implements OnInit {
  employeeForm!: FormGroup;
  isEditMode = false;
  employeeId: string | null = null;
  loading$!: Observable<boolean>;
  error$!: Observable<string | null>;

  constructor(
    private fb: FormBuilder,
    private employeeService: EmployeeService,
    private router: Router,
    private route: ActivatedRoute
  ) {
    this.loading$ = this.employeeService.loading$;
    this.error$ = this.employeeService.error$;
  }

  ngOnInit(): void {
    this.initForm();
    this.employeeId = this.route.snapshot.paramMap.get('id');
    if (this.employeeId) {
      this.isEditMode = true;
      this.loadEmployeeData(this.employeeId);
    }
  }

  private initForm(): void {
    this.employeeForm = this.fb.group({
      employee_id: ['', [Validators.required]],
      first_name: ['', [Validators.required]],
      last_name: ['', [Validators.required]],
      email: ['', [Validators.required, Validators.email]],
      phone: [''],
      department: ['', [Validators.required]],
      position: [''],
      salary: [null],
      hire_date: [''],
      role: ['employee', [Validators.required]],
      shift: ['morning', [Validators.required]],
      initialPassword: ['']
    });
  }

  async loadEmployeeData(id: string): Promise<void> {
    const employee = await this.employeeService.getEmployeeById(id);
    if (employee) {
      const fullName = String(employee.full_name || employee.name || '');
      const nameParts = fullName.split(' ');
      this.employeeForm.patchValue({
        employee_id: employee['employee_id'] || '',
        first_name: nameParts.shift() || '',
        last_name: nameParts.join(' '),
        email: employee.email || '',
        phone: employee['phone'] || '',
        department: employee.department || '',
        position: employee.position || '',
        salary: employee.salary || 0,
        hire_date: employee['hire_date'] || '',
        role: employee.role || 'employee',
        shift: employee['shift'] || 'morning'
      });
    }
  }

  async onSubmit(): Promise<void> {
    if (this.employeeForm.invalid) {
      this.employeeForm.markAllAsTouched();
      return;
    }

    const formData = this.employeeForm.getRawValue();
    if (!this.isEditMode && String(formData.initialPassword || '').length < 10) {
      this.employeeForm.get('initialPassword')?.setErrors({ minlength: true });
      return;
    }

    if (this.isEditMode && this.employeeId) {
      const updated = await this.employeeService.updateEmployee(this.employeeId, formData);
      if (updated) {
        this.router.navigate(['/employees']);
      }
    } else {
      const created = await this.employeeService.addEmployee(formData);
      if (created) {
        this.router.navigate(['/employees']);
      }
    }
  }
}