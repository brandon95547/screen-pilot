# 7. Files on the computer

## Context

A page's upload button opens the system's file window, which is outside the page: the model can't see it and the extension can't click it.

## Choice

- **It stays an extension.** A browser started by a tool such as Playwright is easier for sites to spot as a bot, and is not the user's own signed-in Chrome.
- **Chrome hands the page the file.** While a task presses something, `Page.setInterceptFileChooserDialog` reports that the page wants a file instead of opening the window, and `DOM.setFileInputFiles` gives it one. This is off the rest of the time, so the user's own clicks work as always.
- **The local server finds the file** (`server/files.js`), since an extension can't look through folders. It matches names and folders, never contents, and only in `FILE_FOLDERS`.
- **The model names a file by an id from its own search,** never by a path. A page that tricks it can't make it attach a file from elsewhere on the computer.

- **Reading is narrower than uploading.** The user's company keeps its policies and brand guides in one folder, and the model reads its text documents before it writes anything for the company. Only `COMPANY_FOLDER` and the folders named in `READ_FOLDERS` can be read, and none is set by default: a page that tricks the model could otherwise have it read private documents and type them somewhere.

## Limits

- A drop area that opens no file window when clicked is not covered, nor is a page that uses the browser's newer `showOpenFilePicker`.
- The names, folders, dates and sizes of the files it finds go to the model's provider.
