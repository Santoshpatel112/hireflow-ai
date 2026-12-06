import mongoose, { Document, Schema } from 'mongoose';

export interface IOrganization extends Document {
  _id: mongoose.Types.ObjectId;
  name: string;
  slug: string;
  settings: {
    defaultCurrency: string;
    allowViewerAiRead: boolean;
  };
  createdAt: Date;
  updatedAt: Date;
}

const organizationSchema = new Schema<IOrganization>(
  {
    name: { type: String, required: true, trim: true, maxlength: 120 },
    slug: { type: String, required: true, unique: true, lowercase: true, trim: true },
    settings: {
      defaultCurrency: { type: String, default: 'USD', maxlength: 10 },
      allowViewerAiRead: { type: Boolean, default: true },
    },
  },
  { timestamps: true },
);

export const OrganizationModel = mongoose.model<IOrganization>('Organization', organizationSchema);
