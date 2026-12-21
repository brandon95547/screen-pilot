// Chrome's window for choosing a file is outside the page, where nothing can be clicked. While a task
// presses something, Chrome reports that the page asked for a file instead of opening that window.

const CLOSED_TO_US =
  'Chrome does not let Screen Pilot use files. Ask the user to open chrome://extensions, press Details on Screen Pilot and turn on "Allow access to file URLs".';

/** The page's request for a file, in one tab. */
export class Uploads {
  #request = null;

  constructor(cdp) {
    this.cdp = cdp;
    cdp.on('Page.fileChooserOpened', ({ backendNodeId, mode }, sessionId) => {
      this.#request = { backendNodeId, sessionId, several: mode === 'selectMultiple' };
    });
  }

  /** On while the task presses something, and off again so that the user's own clicks work as always. */
  async watch(enabled) {
    if (enabled) this.#request = null;
    await this.cdp.sendToAll('Page.setInterceptFileChooserDialog', { enabled });
  }

  /** Whether the page has asked for a file that it has not been given. */
  get asked() {
    return this.#request !== null;
  }

  async give(files) {
    if (!this.#request) throw new Error("The page has not asked for a file. Click the page's own upload button first.");
    const { backendNodeId, sessionId, several } = this.#request;
    if (files.length > 1 && !several) throw new Error('The page takes one file at a time here.');
    if (!(await chrome.extension.isAllowedFileSchemeAccess())) throw new Error(CLOSED_TO_US);
    await this.cdp.send('DOM.setFileInputFiles', { files, backendNodeId }, { sessionId });
    this.#request = null;
  }
}
