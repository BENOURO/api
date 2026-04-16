import { IsBoolean, IsIn, IsNumber, IsString, MaxLength, Min, MinLength } from 'class-validator';

const GAS_LEVELS = ['normal', 'warning', 'danger'] as const;
export type GasLevel = (typeof GAS_LEVELS)[number];

export class IngestMq2Dto {
  @IsString()
  @MinLength(2)
  @MaxLength(60)
  title: string;

  @IsString()
  @MinLength(1)
  @MaxLength(60)
  room: string;

  @IsNumber()
  @Min(0)
  gasValue: number;

  @IsBoolean()
  gasDetected: boolean;

  @IsString()
  @IsIn(GAS_LEVELS)
  gasLevel: GasLevel;
}
