import { Module } from '@nestjs/common';
import { EmailService } from './email.service';
import { EmailController } from './email.controller';
import { DatabaseModule } from '@common/database/database.module';
import { EmailQueueService } from './email-queue.service';

@Module({
  imports: [DatabaseModule],
  controllers: [EmailController],
  providers: [EmailService, EmailQueueService],
  exports: [EmailService, EmailQueueService],
})
export class EmailModule {}
