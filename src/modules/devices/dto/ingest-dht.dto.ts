import { IsNumber, IsString, MaxLength, Min, MinLength } from 'class-validator';

export class IngestDhtDto {
  @IsString()
  @MinLength(2)
  @MaxLength(60)
  title: string;

  @IsString()
  @MinLength(1)
  @MaxLength(60)
  room: string;

  @IsNumber()
  temperatureC: number;

  @IsNumber()
  @Min(0)
  humidityPct: number;
}
