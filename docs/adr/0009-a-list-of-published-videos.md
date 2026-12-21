# 9. A list of published videos

## Context

The user wants to see which platforms each video is on. The work log can't show it: it holds only the newest 25 jobs, and one line may cover several videos.

## Choice

- **One page, `Media Library/Published videos.md`, in the company folder.** Each video has one line naming its platforms. It is plain text, like the folder's other pages, and needs no spreadsheet app.
- **The model names the change and the server makes it.** `mark_published` takes titles, a platform, and whether they are there, were taken down or can't go there. The server changes those lines only (`server/published-videos.js`), so the user's own edits stay and the model never rewrites the page.
- **It is marked once, at the end of the job,** for all its videos together, so it takes one step. The user chose this to save tokens. A task that is stopped or fails may leave videos unmarked.
- **It also says which platforms can't take a video, and why,** such as a length limit, so a later task doesn't try again.
- **A platform is a short name and a title is one line,** because a page could trick the model into writing something there that a later task would read.
- **A series is in the same list.** An episode goes up over many posts and several days, so its line also says how far it has got: `X (up to post 4)`. It is marked after each post, not at the end, so a task that stops partway doesn't post the same part twice.

## Limits

- The list is what stops a video from being posted twice: the user chose that over searching the site each time, which costs many steps. A video posted by hand has to be marked too.
