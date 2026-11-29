import mongoose, { Schema, type HydratedDocument, type InferSchemaType } from 'mongoose';

const badgeConfigSchema = new Schema(
  {
    showMobile: { type: Boolean, default: true },
    showCompany: { type: Boolean, default: true },
    showLocation: { type: Boolean, default: true },
  },
  { _id: false },
);

const settingsSchema = new Schema(
  {
    key: { type: String, required: true, unique: true },
    eventName: { type: String, required: true, trim: true },
    eventDate: { type: Date, required: true },
    capacity: { type: Number, required: true, min: 1 },
    registrationOpen: { type: Boolean, required: true, default: true },
    registeredCount: { type: Number, required: true, default: 0, min: 0 },
    badgeConfig: { type: badgeConfigSchema, required: true },
  },
  { timestamps: true },
);

export type SettingsDocument = HydratedDocument<InferSchemaType<typeof settingsSchema>>;

export const Settings = mongoose.model('Settings', settingsSchema);
