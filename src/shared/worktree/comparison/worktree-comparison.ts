import * as z from 'zod'
import { lazyZodSchema } from '../../schema/lazy-zod-schema'

export const MIN_COMPARISON_RUNS = 2
export const MAX_COMPARISON_RUNS = 4
export const MAX_COMPARISON_TITLE_LENGTH = 200
export const MAX_COMPARISON_MODEL_LABEL_LENGTH = 120

/** Marks a worktree as one run of a comparison. The group is every worktree with the same id, so
 *  removing a run's worktree removes it from the group. A label only: it grants nothing. */
export const WorktreeComparisonSchema = lazyZodSchema(() =>
  z
    .object({
      id: z.string().uuid(),
      index: z
        .number()
        .int()
        .min(0)
        .max(MAX_COMPARISON_RUNS - 1),
      size: z.number().int().min(MIN_COMPARISON_RUNS).max(MAX_COMPARISON_RUNS),
      title: z.string().trim().min(1).max(MAX_COMPARISON_TITLE_LENGTH),
      modelLabel: z.string().trim().min(1).max(MAX_COMPARISON_MODEL_LABEL_LENGTH).optional()
    })
    .refine((run) => run.index < run.size, 'Comparison run index is out of range')
)

export type WorktreeComparison = z.infer<typeof WorktreeComparisonSchema>
