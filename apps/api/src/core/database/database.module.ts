import { Global, Module } from '@nestjs/common';
import { createPrismaClient, PrismaService } from './prisma.service.js';

@Global()
@Module({
  providers: [
    {
      provide: PrismaService,
      useFactory: async () => new PrismaService(await createPrismaClient()),
    },
  ],
  exports: [PrismaService],
})
export class DatabaseModule {}
