import { config } from 'dotenv'

// dotenv v17 logs an "injecting env vars" line by default; keep build output quiet.
// Imported first (before env-validating modules) so variables load in time.
// .env.local (what .env.example tells you to create) wins over .env.
config({ path: ['.env.local', '.env'], quiet: true })
