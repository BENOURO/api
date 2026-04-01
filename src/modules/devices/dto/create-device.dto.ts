import { IsBoolean, IsIn, IsNumber, IsString, MaxLength, Min, MinLength } from 'class-validator';
import type { DeviceType } from '../schemas/device.schema';

export class CreateDeviceDto {
  @IsString()
  @MinLength(2)
  @MaxLength(60)
  title: string;

  @IsString()
  @MinLength(1)
  @MaxLength(60)
  room: string;

  @IsString()
  @IsIn(['lighting', 'airConditioning', 'heating', 'fan'] satisfies ReadonlyArray<DeviceType>)
  type: DeviceType;

  @IsBoolean()
  on: boolean;

  @IsNumber()
  @Min(0)
  consumptionKwh: number;

  @IsNumber()
  valueNumber: number;
}
