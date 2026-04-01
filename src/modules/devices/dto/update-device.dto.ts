import { IsBoolean, IsNumber, IsOptional, IsString, MaxLength, Min, MinLength } from 'class-validator';

export class UpdateDeviceDto {
  @IsOptional()
  @IsString()
  @MinLength(2)
  @MaxLength(60)
  title?: string;

  @IsOptional()
  @IsBoolean()
  on?: boolean;

  @IsOptional()
  @IsNumber()
  @Min(0)
  consumptionKwh?: number;

  /** The UI edits the numeric part; server formats it into value string based on device type. */
  @IsOptional()
  @IsNumber()
  valueNumber?: number;
}
