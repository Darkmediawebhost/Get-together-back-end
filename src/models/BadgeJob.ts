import mongoose, { Schema, type InferSchemaType } from 'mongoose';

const badgeJobSchema = new Schema(
  {
    status: {
      type: String,
      required: true,
      enum: ['queued', 'active', 'completed', 'failed'],
      default: 'queued',
    },
    mode: { type: String, required: true, enum: ['inline', 'bullmq'] },
    layout: { type: String, required: true, enum: ['native', 'a4-1', 'a4-4', 'a4-6'] },
    participantIds: { type: [Schema.Types.ObjectId], required: true },
    total: { type: Number, required: true, min: 1 },
    processed: { type: Number, required: true, default: 0 },
    progress: { type: Number, required: true, default: 0, min: 0, max: 100 },
    filePath: { type: String, default: null, select: false },
    error: { type: String, default: null },
    force: { type: Boolean, required: true, default: false },
    createdBy: { type: Schema.Types.ObjectId, ref: 'Admin', required: true },
  },
  { timestamps: true },
);

badgeJobSchema.index({ createdAt: -1 });
badgeJobSchema.index({ status: 1, updatedAt: 1 });

export type BadgeJobDocument = InferSchemaType<typeof badgeJobSchema> & {
  _id: mongoose.Types.ObjectId;
  createdAt: Date;
  updatedAt: Date;
};

export const BadgeJob = mongoose.model('BadgeJob', badgeJobSchema);
