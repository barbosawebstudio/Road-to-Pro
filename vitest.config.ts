import { defineConfig } from 'vitest/config';

export default defineConfig({
  test: {
    env: {
      NODE_ENV: 'test', OPENAI_API_KEY: '', SUPABASE_URL: '', SUPABASE_SECRET_KEY: '',
      SUPABASE_SERVICE_ROLE_KEY: '', SUPABASE_PUBLISHABLE_KEY: '',
    },
  },
});
