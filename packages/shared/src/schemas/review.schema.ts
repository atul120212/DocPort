import { z } from 'zod';

export const createReviewSchema = z.object({
  appointmentId: z.string().uuid(),
  rating: z.coerce.number().int().min(1).max(5),
  comment: z.string().trim().min(5).max(1000).optional(),
});

export const replyReviewSchema = z.object({
  reply: z.string().trim().min(2).max(800),
});

export type CreateReviewDto = z.infer<typeof createReviewSchema>;
export type ReplyReviewDto = z.infer<typeof replyReviewSchema>;
