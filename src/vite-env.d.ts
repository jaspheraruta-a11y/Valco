// Minimal ambient declarations for the Vite env vars used by the app.
// Keeping these local avoids the `types: ["vite/client"]` lookup, which fails
// inside Vercel's serverless function build environment (TS2688).
interface ImportMetaEnv {
  readonly VITE_SUPABASE_URL?: string;
  readonly VITE_SUPABASE_ANON_KEY?: string;
}

interface ImportMeta {
  readonly env: ImportMetaEnv;
}

declare module '*.css';
