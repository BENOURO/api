import { Injectable } from '@nestjs/common';
import { InjectModel } from '@nestjs/mongoose';
import { Model } from 'mongoose';
import { Device, DeviceDocument, DeviceIcon, DeviceType } from '../schemas/device.schema';
import { HistoryService } from '../../history/services/history.service';

export type DeviceRecord = {
  id: string;
  title: string;
  room: string;
  type: DeviceType;
  value: string;
  consumptionKwh: number;
  icon: DeviceIcon;
  on: boolean;
  muted: boolean;
};

type NewDeviceInput = {
  title: string;
  room: string;
  type: DeviceType;
  on: boolean;
  consumptionKwh: number;
  valueNumber: number;
};

type UpdateDeviceInput = {
  title?: string;
  on?: boolean;
  consumptionKwh?: number;
  valueNumber?: number;
};

const DEFAULT_DEVICES: ReadonlyArray<Omit<NewDeviceInput, 'room'> & { room: string }> = [
  {
    title: 'Air conditioning',
    room: 'living',
    type: 'airConditioning',
    on: true,
    consumptionKwh: 2.5,
    valueNumber: 21,
  },
  {
    title: 'LED lights',
    room: 'living',
    type: 'lighting',
    on: true,
    consumptionKwh: 0.5,
    valueNumber: 85,
  },
  {
    title: 'Fan',
    room: 'bedroom',
    type: 'fan',
    on: false,
    consumptionKwh: 0.3,
    valueNumber: 36,
  },
  {
    title: 'Heating',
    room: 'bathroom',
    type: 'heating',
    on: true,
    consumptionKwh: 1.8,
    valueNumber: 22,
  },
  {
    title: 'Kitchen lights',
    room: 'kitchen',
    type: 'lighting',
    on: true,
    consumptionKwh: 0.4,
    valueNumber: 100,
  },
  {
    title: 'Ceiling fan',
    room: 'living',
    type: 'fan',
    on: true,
    consumptionKwh: 0.2,
    valueNumber: 20,
  },
];

@Injectable()
export class DevicesService {
  constructor(
    @InjectModel(Device.name) private readonly deviceModel: Model<DeviceDocument>,
    private readonly historyService: HistoryService,
  ) {}

  async listForUser(userId: string): Promise<DeviceRecord[]> {
    await this.ensureDefaults(userId);

    const devices = await this.deviceModel
      .find({ userId })
      .sort({ createdAt: -1 })
      .lean()
      .exec();

    return devices.map((d) => this.toRecord(d));
  }

  async createForUser(userId: string, input: NewDeviceInput, actorName?: string): Promise<DeviceRecord> {
    const title = input.title.trim();
    const room = input.room.trim();

    const created = await this.deviceModel.create({
      userId,
      title,
      room,
      type: input.type,
      ...deriveComputedFields(input.type, input.valueNumber, input.on),
      consumptionKwh: input.consumptionKwh,
    });

    const saved = await created.save();
    const record = this.toRecord(saved.toObject());

    // Log into history.
    try {
      await this.historyService.createForUser(userId, {
        category: 'devices',
        icon: 'bulb',
        title: "Ajout d'un capteur",
        subtitle: `${record.title} ajouté`,
        actorName: actorName?.trim() || undefined,
        locationLabel: toRoomLabel(record.room),
        detail: record.value ? `Valeur: ${record.value}` : undefined,
      });
    } catch {
      // Ignore history errors.
    }

    return record;
  }

  async updateForUser(
    userId: string,
    id: string,
    patch: UpdateDeviceInput,
    actorName?: string,
  ): Promise<DeviceRecord | null> {
    const before = await this.deviceModel
      .findOne({ _id: id, userId }, { title: 1, room: 1, type: 1, on: 1, value: 1 })
      .lean()
      .exec();

    if (!before) return null;

    const update: Partial<Device> & { $set?: any } = {};

    if (typeof patch.title === 'string') {
      update.title = patch.title.trim();
    }

    if (typeof patch.on === 'boolean') {
      update.on = patch.on;
      update.muted = !patch.on;
    }

    if (typeof patch.consumptionKwh === 'number') {
      update.consumptionKwh = patch.consumptionKwh;
    }

    if (typeof patch.valueNumber === 'number') {
      const computed = deriveComputedFields(before.type as DeviceType, patch.valueNumber, undefined);
      update.value = computed.value;
      update.icon = computed.icon;
    }

    const updated = await this.deviceModel
      .findOneAndUpdate({ _id: id, userId }, { $set: update }, { new: true })
      .lean()
      .exec();

    if (!updated) return null;

    const record = this.toRecord(updated);

    // Best-effort history logging (don't block the API on history issues).
    try {
      const actor = actorName?.trim() || undefined;
      const locationLabel = toRoomLabel(String(updated.room ?? ''));

      if (typeof patch.on === 'boolean') {
        await this.historyService.createForUser(userId, {
          category: 'devices',
          icon: 'bulb',
          title: patch.on ? "Activation de l'appareil" : "Désactivation de l'appareil",
          subtitle: `${record.title} ${patch.on ? 'activé' : 'désactivé'}`,
          actorName: actor,
          locationLabel,
          detail: record.value ? `Valeur: ${record.value}` : undefined,
        });
      } else if (typeof patch.valueNumber === 'number') {
        await this.historyService.createForUser(userId, {
          category: 'devices',
          icon: 'bulb',
          title: 'Réglage appareil',
          subtitle: `${record.title} réglé à ${record.value}`,
          actorName: actor,
          locationLabel,
        });
      } else if (typeof patch.title === 'string') {
        await this.historyService.createForUser(userId, {
          category: 'devices',
          icon: 'bulb',
          title: "Modification de l'appareil",
          subtitle: `${String(before.title ?? 'Appareil')} renommé en ${record.title}`,
          actorName: actor,
          locationLabel,
        });
      }
    } catch {
      // Ignore history errors.
    }

    return record;
  }

  private async ensureDefaults(userId: string): Promise<void> {
    const count = await this.deviceModel
      .countDocuments({ userId })
      .exec();

    if (count > 0) return;

    try {
      await this.deviceModel.insertMany(
        DEFAULT_DEVICES.map((d) => ({
          userId,
          title: d.title,
          room: d.room,
          type: d.type,
          ...deriveComputedFields(d.type, d.valueNumber, d.on),
          consumptionKwh: d.consumptionKwh,
        })),
        { ordered: false },
      );
    } catch {
      // Ignore duplicates / race conditions.
    }
  }

  private toRecord(raw: any): DeviceRecord {
    return {
      id: String(raw._id ?? raw.id),
      title: String(raw.title ?? ''),
      room: String(raw.room ?? ''),
      type: raw.type as DeviceType,
      value: String(raw.value ?? ''),
      consumptionKwh: Number(raw.consumptionKwh ?? 0),
      icon: raw.icon as DeviceIcon,
      on: Boolean(raw.on),
      muted: Boolean(raw.muted),
    };
  }
}

function clampValue(type: DeviceType, value: number): number {
  if (type === 'lighting') return Math.max(0, Math.min(100, value));
  if (type === 'fan') return Math.max(0, Math.min(100, value));
  if (type === 'airConditioning') return Math.max(16, Math.min(30, value));
  if (type === 'heating') return Math.max(16, Math.min(28, value));
  return value;
}

function formatValue(type: DeviceType, valueNumber: number): string {
  const clamped = clampValue(type, valueNumber);
  if (type === 'lighting') return `${Math.round(clamped)}%`;
  if (type === 'fan') return `${Math.round(clamped)}%`;
  if (type === 'airConditioning' || type === 'heating') return `${Math.round(clamped)}°C`;
  return '';
}

function iconForType(type: DeviceType): DeviceIcon {
  if (type === 'airConditioning') return 'wind';
  if (type === 'heating') return 'thermo';
  if (type === 'fan') return 'fan';
  return 'bulb';
}

function deriveComputedFields(type: DeviceType, valueNumber: number, on?: boolean): Pick<Device, 'value' | 'icon' | 'muted'> {
  return {
    value: formatValue(type, valueNumber),
    icon: iconForType(type),
    muted: typeof on === 'boolean' ? !on : false,
  };
}

function toRoomLabel(roomKey: string): string | undefined {
  const key = (roomKey ?? '').trim();
  if (!key) return undefined;
  const map: Record<string, string> = {
    living: 'Living room',
    kitchen: 'Kitchen',
    bedroom: 'Bedroom',
    bathroom: 'Bathroom',
    office: 'Office',
  };
  return map[key] ?? key;
}
