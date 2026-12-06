import { NextFunction, Request, Response } from 'express';
import { z } from 'zod';
import { sendSuccess } from '../../utils/apiResponse';
import {
  createConversation,
  deleteConversation,
  getConversation,
  listConversations,
  sendAiChatMessage,
} from './aiAgent.service';

export const chatRequestSchema = z.object({
  conversationId: z.string().trim().optional(),
  message: z.string().trim().min(1).max(2000),
  clientRequestId: z.string().uuid(),
}).strict();

export const createConversationSchema = z.object({
  title: z.string().trim().max(160).optional(),
}).strict();

export async function listConversationsController(
  req: Request,
  res: Response,
  next: NextFunction,
): Promise<void> {
  try {
    const items = await listConversations(req.auth!);
    sendSuccess(res, items);
  } catch (err) {
    next(err);
  }
}

export async function createConversationController(
  req: Request,
  res: Response,
  next: NextFunction,
): Promise<void> {
  try {
    const body = req.body as z.infer<typeof createConversationSchema>;
    const conv = await createConversation(req.auth!, body.title);
    sendSuccess(res, conv, 201);
  } catch (err) {
    next(err);
  }
}

export async function getConversationController(
  req: Request,
  res: Response,
  next: NextFunction,
): Promise<void> {
  try {
    const conv = await getConversation(req.auth!, String(req.params.id));
    sendSuccess(res, conv);
  } catch (err) {
    next(err);
  }
}

export async function deleteConversationController(
  req: Request,
  res: Response,
  next: NextFunction,
): Promise<void> {
  try {
    const result = await deleteConversation(req.auth!, String(req.params.id));
    sendSuccess(res, result);
  } catch (err) {
    next(err);
  }
}

export async function chatController(
  req: Request,
  res: Response,
  next: NextFunction,
): Promise<void> {
  try {
    const body = req.body as z.infer<typeof chatRequestSchema>;
    const result = await sendAiChatMessage({
      auth: req.auth!,
      conversationId: body.conversationId,
      message: body.message,
      clientRequestId: body.clientRequestId,
      requestId: req.requestId,
    });
    sendSuccess(res, result);
  } catch (err) {
    next(err);
  }
}
