import { createParamDecorator, ExecutionContext } from '@nestjs/common';
import { LEGACY_DEFAULT_TENANT_KEY } from 'src/auth/domain/enums/user-role.enum';

export const TenantPk = createParamDecorator((_data: unknown, ctx: ExecutionContext): string => {
  const request = ctx.switchToHttp().getRequest();
  return request.tenantPk || request.user?.activeTenantPk || request.user?.tenantKey || LEGACY_DEFAULT_TENANT_KEY;
});
