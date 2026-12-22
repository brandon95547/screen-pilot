# What the extension and the server say

JSON over HTTP on `127.0.0.1:8765`. Every request must come from the extension's own origin. `server/protocol.js` checks the requests.

| Request                    | Body                                          | Reply                                    |
| -------------------------- | --------------------------------------------- | ---------------------------------------- |
| `POST /sessions`           | `{ task, platform, tabs, image? }`            | `{ id, imageType, text, actions, done }` |
| `POST /sessions/:id/turns` | `{ results }`, or `{ message, tabs, image? }` | `{ text, actions, done }`                |
| `POST /files`              | `{ words }`                                   | `{ files, more }`                        |
| `POST /documents`          | `{ path }`                                    | `{ text, more }`                         |
| `POST /work-log`           | `{ entry }`                                   | `{}`                                     |
| `POST /published-videos`   | `{ videos, platform, status, reason, posts }` | `{ added }`                              |
| `POST /notes`              | `{ path, entry }`                             | `{}`                                     |
| `POST /pages`              | `{ path, name, text }`                        | `{}`                                     |
| `POST /web/search`         | `{ query }`                                   | `{ text }`                               |
| `POST /web/page`           | `{ url }`                                     | `{ text }`                               |
| `DELETE /sessions/:id`     |                                               | `{}`                                     |

An error replies `{ error }`, a sentence that can be shown as it is.

- `tabs` is `[{ id, title, url, active }]`, and `image` is `{ mediaType, data, width, height }`, with the data in base64. `imageType` is the kind of picture the model takes; the first one may be a JPEG or a PNG.
- `files` is `[{ path, shown, size, modified }]`, and `more` counts those left out.
- `posts` is how many of a series episode's posts are up, counted from the first. It is 0 for a video.
- `added` is the titles that were not in the list of published videos before.
- When `done` is false, every action needs one result, in the same order.
- Once `done` is true, a `message` carries the conversation on.

## Actions

Each has an `id`, a `type`, and a `tabId` if it is not for the current tab. Positions are pixels in the last screenshot. Two more fields are optional: `note`, what the model says it is doing, and `confirm`, the model's reason for wanting the user's OK first.

| Type                                 | Fields                                            |
| ------------------------------------ | ------------------------------------------------- |
| `navigate`                           | `url`, or `back`, `forward`, `reload`             |
| `screenshot`, `new_tab`, `list_tabs` |                                                   |
| `switch_tab`, `close_tab`            | `tabId`                                           |
| `zoom`                               | `left`, `top`, `right`, `bottom`                  |
| `click`                              | `x`, `y`, `button`, `count`, `modifiers?`         |
| `hover`                              | `x`, `y`                                          |
| `drag`                               | `from`, `to`                                      |
| `scroll`                             | `x`, `y`, `direction`, `amount`                   |
| `type`                               | `text`                                            |
| `key`                                | `keys`, `repeat`                                  |
| `wait`                               | `seconds`                                         |
| `find_files`                         | `words`                                           |
| `read_document`                      | `file`: an id from `find_files`                   |
| `log_work`                           | `entry`: one line for the work log                |
| `mark_published`                     | `videos`, `platform`, `status`, `reason`, `posts` |
| `add_note`                           | `file`: an id from `find_files`; `entry`          |
| `write_page`                         | `file`: an id from `find_files`; `name`, `text`   |
| `search_web`                         | `query`                                           |
| `read_web_page`                      | `url`                                             |
| `attach_files`                       | `files`: ids from `find_files`                    |
| `ask_user`                           | `question`                                        |
| `invalid`                            | `message`: a call that cannot be done             |

## Results

`{ id, status, text?, image?, tabs?, openedTabIds? }`, where `status` is `ok`, `error` or `skipped`. The first error skips the actions after it. The last action that was tried carries a fresh picture, unless the turn only read documents or wrote in the company's pages, which changes nothing on screen. `tabs` holds the tabs the task uses; for `list_tabs` it holds the user's other open tabs too.
