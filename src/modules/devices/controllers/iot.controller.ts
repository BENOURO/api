import { Body, Controller, ForbiddenException, Headers, Post } from '@nestjs/common';
import { IngestMq2Dto } from '../dto/ingest-mq2.dto';
import { DevicesService } from '../services/devices.service';

@Controller('iot')
export class IotController {
	constructor(private readonly devicesService: DevicesService) {}

	private getEnv(requiredKey: string, legacyKey?: string): string {
		const value = process.env[requiredKey] ?? (legacyKey ? process.env[legacyKey] : undefined);
		if (!value) {
			const keys = legacyKey ? `${requiredKey} (or legacy ${legacyKey})` : requiredKey;
			throw new ForbiddenException(`${keys} is not configured`);
		}
		return value;
	}

	@Post('mq2')
	async ingestMq2(@Body() dto: IngestMq2Dto, @Headers('x-api-key') apiKey?: string) {
		const expectedKey = this.getEnv('IOT_INGEST_API_KEY', 'IOT_API_KEY');
		if (!apiKey || apiKey !== expectedKey) throw new ForbiddenException('Invalid API key');

		const userId = this.getEnv('IOT_INGEST_USER_ID', 'IOT_USER_ID');

		return this.devicesService.upsertGasForUser(userId, dto);
	}
}
