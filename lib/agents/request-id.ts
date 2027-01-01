import { z } from 'zod'

// Route, database and signed-payload identifiers use the canonical agent slug alphabet.
export const AgentRequestIdSchema = z
  .string()
  .trim()
  .min(1)
  .max(200)
  .regex(/^[a-zA-Z0-9][a-zA-Z0-9_-]*$/)
