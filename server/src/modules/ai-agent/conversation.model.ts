import mongoose, { Document, Schema } from 'mongoose';

export interface IStructuredSource {
  type: 'candidate' | 'job' | 'application' | 'document' | 'pipeline';
  recordId: string;
  label: string;
  field?: string;
  value?: string | number | string[];
  pageNumber?: number | null;
  chunkId?: string;
  excerpt?: string;
  retrievedAt: string;
}

export interface IStructuredAgentResponse {
  answer: string;
  sources: IStructuredSource[];
  confidence: 'high' | 'medium' | 'low';
  insufficientEvidence: boolean;
}

export interface IChatMessage {
  role: 'user' | 'assistant';
  content: string;
  structuredResponse?: IStructuredAgentResponse;
  toolsUsed?: string[];
  proposedActions?: Array<Record<string, unknown>>;
  clientRequestId?: string;
  createdAt: Date;
}

export interface IChatConversation extends Document {
  _id: mongoose.Types.ObjectId;
  organizationId: mongoose.Types.ObjectId;
  userId: mongoose.Types.ObjectId;
  title: string;
  messages: IChatMessage[];
  createdAt: Date;
  updatedAt: Date;
}

const chatConversationSchema = new Schema<IChatConversation>(
  {
    organizationId: {
      type: Schema.Types.ObjectId,
      ref: 'Organization',
      required: true,
      index: true,
    },
    userId: { type: Schema.Types.ObjectId, ref: 'User', required: true, index: true },
    title: { type: String, required: true, default: 'New Conversation', maxlength: 160 },
    messages: [
      {
        role: { type: String, enum: ['user', 'assistant'], required: true },
        content: { type: String, required: true },
        structuredResponse: { type: Schema.Types.Mixed },
        toolsUsed: { type: [String], default: [] },
        proposedActions: { type: [Schema.Types.Mixed], default: [] },
        clientRequestId: { type: String },
        createdAt: { type: Date, default: Date.now },
      },
    ],
  },
  { timestamps: true },
);

chatConversationSchema.index({ organizationId: 1, userId: 1, updatedAt: -1 });

export const ChatConversationModel = mongoose.model<IChatConversation>(
  'ChatConversation',
  chatConversationSchema,
);
