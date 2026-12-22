import { z } from 'zod';

// The functions that are ours rather than any model's, for every model: what it is told, and what it becomes.

const text = { type: 'string' };
const object = (properties) => ({
  type: 'object',
  properties,
  required: Object.keys(properties),
  additionalProperties: false,
});

export const ownFunctions = [
  {
    name: 'ask_user',
    description:
      'Ask the user one question, or ask them to do a step themselves in the page, and wait for their typed answer.',
    parameters: object({ question: text }),
  },
  {
    name: 'find_files',
    description:
      "Look for a file on the user's computer, to upload it or read it. It matches words in the names of files and folders, and lists the newest first. You get names and dates, not what is in the files.",
    parameters: object({
      words: { ...text, description: 'Such as "golf shoes jpg" or "Downloads pdf". Empty for the newest files.' },
    }),
  },
  {
    name: 'read_document',
    description:
      "Read a text document you found with find_files. Only the user's company folder and the folders they added to it can be read: policies, brand guides, accounts, plans and content to post.",
    parameters: object({ file_id: { ...text, description: 'The id from find_files, such as "file-1".' } }),
  },
  {
    name: 'log_work',
    description:
      "Add one line to the company's work log, once a company job is done. Say what was done, where, and what is left, such as: Posted DNA and Freedom to YouTube. Ascension was already there.",
    parameters: object({ entry: { ...text, description: 'One or two short sentences, at most 300 characters.' } }),
  },
  {
    name: 'add_note',
    description:
      'Add one dated entry to the end of a company notes page, one whose name ends in "notes" (such as Market notes), or of any page in your own job folder, to keep what you learned or found for later. Find the page with find_files first.',
    parameters: object({
      file_id: { ...text, description: 'The id from find_files, such as "file-1".' },
      entry: { ...text, description: 'What to keep, at most 1,000 characters, with where it came from.' },
    }),
  },
  {
    name: 'write_page',
    description:
      'Make a page, or replace one, in your own job folder: the folder that holds your job description. Your job description itself cannot be changed. To change a page, read it first, then send it whole.',
    parameters: object({
      file_id: {
        ...text,
        description: 'The id from find_files of any page in that folder, such as your job description.',
      },
      name: { ...text, description: 'The page\'s name, such as "Trade log".' },
      text: { ...text, description: 'The whole page, in Markdown.' },
    }),
  },
  {
    name: 'search_web',
    description:
      'Search the web without opening a page. You get the top 10 results, each with its title, date, address and a summary.',
    parameters: object({ query: { ...text, description: 'Words, such as "Nvidia earnings November 2026".' } }),
  },
  {
    name: 'read_web_page',
    description:
      'Read a web page as text without opening it in the browser, such as a search result. Some pages cannot be read this way; open those in the browser.',
    parameters: object({ url: { ...text, description: 'The full address, starting with https://.' } }),
  },
  {
    name: 'mark_published',
    description:
      "Keep the company's list of which platforms each video and series episode is on. For videos, call it once at the end of the job, or when it stops partway, for all of them together: one call for each platform and status, in the same turn as log_work. For a series, call it after each post.",
    parameters: object({
      videos: {
        type: 'array',
        items: text,
        minItems: 1,
        description:
          'The titles of the videos or the episode, exactly as the company lists them and without the length.',
      },
      platform: { ...text, description: 'Such as "X" or "YouTube".' },
      status: {
        type: 'string',
        enum: ['published', 'cannot', 'removed'],
        description: 'published: there now. cannot: the platform will not take them. removed: taken down.',
      },
      reason: { ...text, description: 'For cannot, why, such as "longer than 2:20". Otherwise empty.' },
      posts: {
        type: 'integer',
        description: 'For a series episode, the number of the last of its posts that is up, such as 4. For a video, 0.',
      },
    }),
  },
  {
    name: 'attach_files',
    description:
      "Give the page files you found with find_files. First click the page's own button for adding a photo or file; it then asks for them here, and no file window opens.",
    parameters: object({
      file_ids: { type: 'array', items: text, minItems: 1, description: 'The ids from find_files, such as "file-1".' },
    }),
  },
];

/** For each, the input it takes and the extension's actions for it. */
export const ownTranslations = {
  ask_user: [z.object({ question: z.string().min(1) }), ({ question }) => [{ type: 'ask_user', question }]],
  find_files: [z.object({ words: z.string().max(200) }), ({ words }) => [{ type: 'find_files', words }]],
  read_document: [z.object({ file_id: z.string() }), ({ file_id: file }) => [{ type: 'read_document', file }]],
  log_work: [z.object({ entry: z.string().trim().min(1).max(300) }), ({ entry }) => [{ type: 'log_work', entry }]],
  add_note: [
    z.object({ file_id: z.string(), entry: z.string().trim().min(1).max(1000) }),
    ({ file_id: file, entry }) => [{ type: 'add_note', file, entry }],
  ],
  write_page: [
    z.object({ file_id: z.string(), name: z.string().trim().min(1).max(100), text: z.string().max(100_000) }),
    ({ file_id: file, name, text }) => [{ type: 'write_page', file, name, text }],
  ],
  search_web: [z.object({ query: z.string().trim().min(1).max(500) }), ({ query }) => [{ type: 'search_web', query }]],
  read_web_page: [z.object({ url: z.string().trim().min(1).max(8192) }), ({ url }) => [{ type: 'read_web_page', url }]],
  mark_published: [
    z.object({
      videos: z.array(z.string().trim().min(1)).min(1),
      platform: z.string(),
      status: z.enum(['published', 'cannot', 'removed']),
      reason: z.string().default(''),
      posts: z.number().int().min(0).default(0),
    }),
    (change) => [{ type: 'mark_published', ...change }],
  ],
  attach_files: [
    z.object({ file_ids: z.array(z.string()).min(1).max(20) }),
    ({ file_ids: files }) => [{ type: 'attach_files', files }],
  ],
};
