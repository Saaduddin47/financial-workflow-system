import { Module } from '@nestjs/common';
import { DepartmentsService } from './departments.service.js';
import { EmployeesService } from './employees.service.js';
import {
  DepartmentsController,
  EmployeesController,
  ProfileController,
} from './people.controllers.js';
import { ProfileService } from './profile.service.js';

@Module({
  controllers: [DepartmentsController, EmployeesController, ProfileController],
  providers: [DepartmentsService, EmployeesService, ProfileService],
})
export class PeopleModule {}
