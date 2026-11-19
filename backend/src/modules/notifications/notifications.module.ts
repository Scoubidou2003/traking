import { Controller, Get, Module, Query } from '@nestjs/common';
import { ApiBearerAuth, ApiOperation, ApiTags } from '@nestjs/swagger';
import { RequirePermissions } from '../../common/decorators/require-permissions.decorator';
import { CurrentUser } from '../../common/decorators/current-user.decorator';
import { ApiAuthErrors } from '../../common/decorators/api-responses.decorator';
import { RequestUser } from '../../common/authz/types';
import { LogisticsPermission as P } from '../../common/authz/logistics-rbac';
import { PaginationDto } from '../../common/dto/pagination.dto';
import { LoggerService } from '../../common/logging/logger.service';
import { EmailModule } from '../email/email.module';
import { NotificationsService } from './notifications.service';

@ApiTags('Notifications')
@ApiAuthErrors()
@ApiBearerAuth('JWT')
@Controller('notifications')
export class NotificationsController {
  constructor(private readonly service: NotificationsService) {}

  @RequirePermissions(P.ORG_MANAGE)
  @Get()
  @ApiOperation({
    summary: 'Delivery log of customer notifications (pending / sent / failed / skipped)',
  })
  list(@Query() q: PaginationDto, @CurrentUser() user: RequestUser) {
    return this.service.list(user, q.page, q.limit);
  }
}

@Module({
  imports: [EmailModule],
  controllers: [NotificationsController],
  providers: [NotificationsService, LoggerService],
})
export class NotificationsModule {}
