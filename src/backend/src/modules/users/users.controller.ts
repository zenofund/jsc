import { Controller, Get, Post, Body, Param, Delete, Put, Patch, UseGuards, Request, BadRequestException } from '@nestjs/common';
import { ApiTags, ApiOperation, ApiBearerAuth, ApiResponse } from '@nestjs/swagger';
import { AuthService } from '../auth/auth.service';
import { RolesGuard } from '@common/guards/roles.guard';
import { Roles } from '@common/decorators/roles.decorator';
import { SkipAudit } from '../../common/decorators/skip-audit.decorator';

@ApiTags('Users')
@ApiBearerAuth()
@Controller('users')
@UseGuards(RolesGuard)
@SkipAudit()
export class UsersController {
  constructor(private readonly authService: AuthService) {}

  @Get()
  @Roles('super_admin')
  @ApiOperation({ summary: 'Get all users' })
  @ApiResponse({ status: 200, description: 'List of users retrieved successfully' })
  async getAllUsers() {
    return this.authService.getAllUsers();
  }

  @Get('permission-catalog')
  @Roles('super_admin')
  @ApiOperation({ summary: 'Get permission catalog and role templates' })
  @ApiResponse({ status: 200, description: 'Permission catalog retrieved successfully' })
  async getPermissionCatalog() {
    return this.authService.getPermissionCatalog();
  }

  @Put('permission-templates/:role')
  @Roles('super_admin')
  @ApiOperation({ summary: 'Update a role permission template' })
  async updateRolePermissionTemplate(
    @Param('role') role: string,
    @Body() body: { permissions?: string[] },
    @Request() req,
  ) {
    return this.authService.updateRolePermissionTemplate(role, body?.permissions, req.user.userId);
  }

  @Post()
  @Roles('super_admin')
  @ApiOperation({ summary: 'Create new user' })
  @ApiResponse({ status: 201, description: 'User created successfully' })
  async createUser(@Body() createUserDto: any, @Request() req) {
    return this.authService.createUser(createUserDto, req.user.userId);
  }

  @Put(':id')
  @Roles('super_admin')
  @ApiOperation({ summary: 'Update user' })
  @ApiResponse({ status: 200, description: 'User updated successfully' })
  async updateUser(@Param('id') id: string, @Body() updateUserDto: any, @Request() req) {
    return this.authService.updateUser(id, updateUserDto, req.user.userId);
  }

  @Patch(':id/password')
  @Roles('super_admin')
  @ApiOperation({ summary: 'Set user password (Admin only)' })
  @ApiResponse({ status: 200, description: 'Password updated successfully' })
  async setUserPassword(@Param('id') id: string, @Body() body: any, @Request() req) {
    const newPassword = String(body?.newPassword || '').trim();
    const confirmPassword = String(body?.confirmPassword || '').trim();

    if (!newPassword) {
      throw new BadRequestException('New password is required');
    }
    if (newPassword !== confirmPassword) {
      throw new BadRequestException('New password and confirm password do not match');
    }

    const mustChangePassword = body?.must_change_password ?? body?.mustChangePassword ?? true;
    const service = this.authService as AuthService & {
      adminSetUserPassword: (targetUserId: string, nextPassword: string, adminUserId: string, mustChangePassword?: boolean) => any;
    };
    return service.adminSetUserPassword(id, newPassword, req.user.userId, Boolean(mustChangePassword));
  }

  @Delete(':id')
  @Roles('super_admin')
  @ApiOperation({ summary: 'Delete user' })
  @ApiResponse({ status: 200, description: 'User deleted successfully' })
  async deleteUser(@Param('id') id: string, @Request() req) {
    return this.authService.deleteUser(id, req.user.userId);
  }
}
