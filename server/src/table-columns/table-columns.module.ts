import { Module } from '@nestjs/common';
import { TableColumnsController } from './table-columns.controller';
import { TableColumnsService } from './table-columns.service';

@Module({ providers: [TableColumnsService], controllers: [TableColumnsController], exports: [TableColumnsService] })
export class TableColumnsModule {}
