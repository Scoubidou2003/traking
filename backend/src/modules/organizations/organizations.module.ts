import { Module } from '@nestjs/common';
import { EmailModule } from '../email/email.module';
import { LoggerService } from '../../common/logging/logger.service';
import { CurrentOrganizationController, PlatformController } from './organizations.controller';
import { OrganizationsService } from './organizations.service';
import { MembersService } from './members.service';
import { BusinessRequestsService } from './business-requests.service';

@Module({
  imports: [EmailModule],
  controllers: [CurrentOrganizationController, PlatformController],
  providers: [OrganizationsService, MembersService, BusinessRequestsService, LoggerService],
  exports: [OrganizationsService, MembersService, BusinessRequestsService],
})
export class OrganizationsModule {}
