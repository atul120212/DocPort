import { z } from 'zod';

export const searchDoctorsQuerySchema = z.object({
  q: z.string().trim().max(120).optional(),
  specialty: z.string().trim().max(80).optional(),
  area: z.string().trim().max(80).optional(),
  city: z.string().trim().max(80).default('aligarh'),
  minFee: z.coerce.number().int().min(0).optional(),
  maxFee: z.coerce.number().int().min(0).optional(),
  minExperience: z.coerce.number().int().min(0).max(70).optional(),
  minRating: z.coerce.number().min(1).max(5).optional(),
  gender: z.enum(['male', 'female', 'other']).optional(),
  language: z.string().trim().max(40).optional(),
  availability: z.enum(['today', 'tomorrow', 'any']).optional(),
  lat: z.coerce.number().min(-90).max(90).optional(),
  lng: z.coerce.number().min(-180).max(180).optional(),
  maxDistanceKm: z.coerce.number().min(0.5).max(100).optional(),
  sort: z
    .enum(['relevance', 'distance', 'fee_asc', 'fee_desc', 'experience', 'rating', 'availability'])
    .default('relevance'),
  page: z.coerce.number().int().min(1).default(1),
  limit: z.coerce.number().int().min(1).max(50).default(20),
});

export type SearchDoctorsQueryDto = z.infer<typeof searchDoctorsQuerySchema>;
