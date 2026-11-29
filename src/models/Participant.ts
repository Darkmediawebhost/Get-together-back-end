import mongoose, { Schema, type InferSchemaType } from 'mongoose';

const participantSchema = new Schema(
  {
    registrationId: { type: String, required: true, unique: true },
    fullName: { type: String, required: true, trim: true, maxlength: 80 },
    mobileNumber: { type: String, required: true, unique: true },
    email: { type: String, required: true, unique: true, lowercase: true, trim: true },
    company: { type: String, required: true, trim: true, maxlength: 80 },
    location: { type: String, required: true, trim: true, maxlength: 80 },
    photoUrl: { type: String, required: true },
    photoPublicId: { type: String, required: true, select: false },
    qrToken: { type: String, required: true, unique: true, select: false },
    accessToken: { type: String, required: true, unique: true, select: false },
    registrationStatus: {
      type: String,
      required: true,
      enum: ['pending', 'approved', 'rejected'],
      default: 'pending',
    },
    badgeGenerated: { type: Boolean, required: true, default: false },
    checkedIn: { type: Boolean, required: true, default: false },
    checkInDate: { type: Date, default: null },
    checkedInBy: { type: Schema.Types.ObjectId, ref: 'Admin', default: null },
  },
  { timestamps: true },
);

// Default admin list: filter by status, newest first.
participantSchema.index({ registrationStatus: 1, createdAt: -1 });
participantSchema.index({ createdAt: -1 });
participantSchema.index({ fullName: 1 });
participantSchema.index({ company: 1 });
participantSchema.index({ checkedIn: 1 });
// Prefix/text search across the fields staff actually type.
participantSchema.index(
  {
    fullName: 'text',
    company: 'text',
    location: 'text',
    email: 'text',
    registrationId: 'text',
    mobileNumber: 'text',
  },
  {
    name: 'participant_search',
    weights: {
      fullName: 5,
      registrationId: 5,
      mobileNumber: 4,
      company: 3,
      email: 2,
      location: 1,
    },
  },
);

export type ParticipantDocument = InferSchemaType<typeof participantSchema> & {
  _id: mongoose.Types.ObjectId;
  createdAt: Date;
  updatedAt: Date;
};

export const Participant = mongoose.model('Participant', participantSchema);
