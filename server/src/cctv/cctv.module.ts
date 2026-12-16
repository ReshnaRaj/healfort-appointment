import { Module } from '@nestjs/common';
import { CctvController } from './cctv.controller';
import { CctvService } from './cctv.service';
import { StreamService } from './stream.service';

@Module({ controllers: [CctvController], providers: [CctvService, StreamService] })
export class CctvModule {}
