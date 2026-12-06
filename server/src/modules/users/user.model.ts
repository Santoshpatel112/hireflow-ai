import mongoose, { Document, Schema } from 'mongoose';
import { USER_ROLES, USER_STATUSES, UserRole, UserStatus } from '../../types/auth.types';

export interface IUser extends Document {
  _id: mongoose.Types.ObjectId;
  organizationId: mongoose.Types.ObjectId;
  fullName: string;
  email: string;
  passwordHash: string;
  role: UserRole;
  status: UserStatus;
  lastLoginAt?: Date;
  createdAt: Date;
  updatedAt: Date;
}

const userSchema = new Schema<IUser>(
  {
    organizationId: {
      type: Schema.Types.ObjectId,
      ref: 'Organization',
      required: true,
      index: true,
    },
    fullName: { type: String, required: true, trim: true, maxlength: 120 },
    email: { type: String, required: true, unique: true, lowercase: true, trim: true },
    passwordHash: { type: String, required: true, select: false },
    role: { type: String, enum: USER_ROLES, required: true, default: 'RECRUITER' },
    status: { type: String, enum: USER_STATUSES, required: true, default: 'ACTIVE' },
    lastLoginAt: { type: Date },
  },
  { timestamps: true },
);

userSchema.index({ organizationId: 1, role: 1 });

export const UserModel = mongoose.model<IUser>('User', userSchema);
