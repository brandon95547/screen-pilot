import { z } from 'zod';

// An empty line in .env means "use the default".
const withDefault = (schema, value) => z.preprocess((v) => (v === '' ? undefined : v), schema.default(value));

const foldersIn = (line) =>
  line
    .split(',')
    .map((folder) => folder.trim())
    .filter(Boolean);

const schema = z.object({
  PROVIDER: withDefault(z.string(), 'gemini'),
  // Each provider has its own default for these two.
  MODEL: withDefault(z.string().optional(), undefined),
  EFFORT: withDefault(z.string().optional(), undefined),
  GEMINI_API_KEY: withDefault(z.string().optional(), undefined),
  DEEPSEEK_API_KEY: withDefault(z.string().optional(), undefined),
  FILE_FOLDERS: withDefault(z.string(), '~/Desktop,~/Documents,~/Downloads,~/Pictures,~/Movies'),
  COMPANY_FOLDER: withDefault(z.string().optional(), undefined),
  READ_FOLDERS: withDefault(z.string(), ''),
  PORT: withDefault(z.coerce.number().int().positive(), 8765),
});

export function readConfig(env) {
  const {
    PROVIDER,
    MODEL,
    EFFORT,
    GEMINI_API_KEY,
    DEEPSEEK_API_KEY,
    FILE_FOLDERS,
    COMPANY_FOLDER,
    READ_FOLDERS,
    PORT,
  } = schema.parse(env);
  return {
    provider: PROVIDER,
    model: MODEL,
    effort: EFFORT,
    geminiKey: GEMINI_API_KEY,
    deepseekKey: DEEPSEEK_API_KEY,
    fileFolders: foldersIn(FILE_FOLDERS),
    companyFolder: COMPANY_FOLDER,
    readFolders: [...(COMPANY_FOLDER ? [COMPANY_FOLDER] : []), ...foldersIn(READ_FOLDERS)],
    port: PORT,
  };
}
