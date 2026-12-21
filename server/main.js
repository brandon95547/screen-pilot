import { readFileSync } from 'node:fs';
import { createApp } from './app.js';
import { readConfig } from './config.js';
import { extensionId } from './extension-id.js';
import { createDocumentReader, createFileFinder } from './files.js';
import { createNotes } from './notes.js';
import { createProvider } from './providers/index.js';
import { createPublishedVideos } from './published-videos.js';
import { Sessions } from './sessions.js';
import { createWeb } from './web.js';
import { createWorkLog } from './work-log.js';

const config = readConfig(process.env);
const provider = createProvider(config);
const manifest = JSON.parse(readFileSync(new URL('../extension/manifest.json', import.meta.url), 'utf8'));

const app = createApp({
  sessions: new Sessions({ startConversation: provider.start }),
  findFiles: createFileFinder({ folders: config.fileFolders }),
  readDocument: createDocumentReader({ folders: config.readFolders }),
  logWork: createWorkLog({ folder: config.companyFolder }),
  markPublished: createPublishedVideos({ folder: config.companyFolder }),
  addNote: createNotes({ folder: config.companyFolder }),
  web: createWeb({ key: config.deepseekKey }),
  allowedOrigin: `chrome-extension://${extensionId(manifest.key)}`,
});

// Loopback only: nothing else on the network can reach it.
app.listen(config.port, '127.0.0.1', () => {
  console.log(`Screen Pilot is listening on http://127.0.0.1:${config.port} with ${provider.model}.`);
});
