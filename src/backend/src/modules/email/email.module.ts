import { Module } from '@nestjs/common';
import { EmailService } from './email.service';
import { EmailController } from './email.controller';
import { DatabaseModule } from '@common/database/database.module';
import { EmailQueueService } from './email-queue.service';
import { EmailQueueProcessorService } from './email-queue-processor.service';

@Module({
  imports: [DatabaseModule],
  controllers: [EmailController],
  providers: [EmailService, EmailQueueService, EmailQueueProcessorService],
  exports: [EmailService, EmailQueueService, EmailQueueProcessorService],
})
export class EmailModule {}
