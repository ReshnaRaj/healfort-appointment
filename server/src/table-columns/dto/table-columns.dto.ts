import { ApiProperty } from '@nestjs/swagger';
import { IsObject } from 'class-validator';

export class SetColumnLabelsDto {
  @ApiProperty({
    description: 'columnKey → new header text. An empty string or null removes the custom name (the built-in default is shown again).',
    example: { patientName: 'Client', doctorName: null },
  })
  @IsObject() labels: Record<string, string | null>;
}
