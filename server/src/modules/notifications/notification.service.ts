import mongoose from 'mongoose';
import { NotificationModel, NotificationType } from './notification.model';

export async function createNotification(input: {
  organizationId: string;
  userId: string;
  type: NotificationType;
  title: string;
  message: string;
  entityType?: string;
  entityId?: string;
}): Promise<void> {
  await NotificationModel.create({
    organizationId: new mongoose.Types.ObjectId(input.organizationId),
    userId: new mongoose.Types.ObjectId(input.userId),
    type: input.type,
    title: input.title,
    message: input.message,
    entityType: input.entityType,
    entityId: input.entityId,
  });
}

export async function listUserNotifications(organizationId: string, userId: string, limit = 25) {
  const filter = {
    organizationId: new mongoose.Types.ObjectId(organizationId),
    userId: new mongoose.Types.ObjectId(userId),
  };
  const [items, unreadCount] = await Promise.all([
    NotificationModel.find(filter).sort({ createdAt: -1 }).limit(limit).lean(),
    NotificationModel.countDocuments({ ...filter, isRead: false }),
  ]);
  return { items, unreadCount };
}

export async function markNotificationRead(
  organizationId: string,
  userId: string,
  notificationId: string,
) {
  if (!mongoose.isValidObjectId(notificationId)) return null;
  return NotificationModel.findOneAndUpdate(
    {
      _id: new mongoose.Types.ObjectId(notificationId),
      organizationId: new mongoose.Types.ObjectId(organizationId),
      userId: new mongoose.Types.ObjectId(userId),
    },
    { isRead: true },
    { new: true },
  ).lean();
}

export async function markAllNotificationsRead(organizationId: string, userId: string) {
  await NotificationModel.updateMany(
    {
      organizationId: new mongoose.Types.ObjectId(organizationId),
      userId: new mongoose.Types.ObjectId(userId),
      isRead: false,
    },
    { isRead: true },
  );
}
