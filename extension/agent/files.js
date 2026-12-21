const day = (time) => new Date(time).toLocaleDateString('en-US', { year: 'numeric', month: 'short', day: 'numeric' });
const size = (bytes) => (bytes < 1e6 ? `${Math.ceil(bytes / 1e3)} KB` : `${(bytes / 1e6).toFixed(1)} MB`);

/**
 * The files a task has found on this computer. The model names them by an id, so it can only attach
 * one that a search turned up.
 */
export class FoundFiles {
  #paths = new Map();

  /** `search(words)` and `open(path)` ask the local server. */
  constructor(search, open) {
    Object.assign(this, { search, open });
  }

  async find(words) {
    const { files, more } = await this.search(words);
    if (!files.length) return 'No file matches. Try other or fewer words, or ask the user what it is called.';
    const lines = files.map(
      (file) => `${this.#idOf(file.path)}: ${file.shown} (${day(file.modified)}, ${size(file.size)})`,
    );
    return [...lines, ...(more ? [`And ${more} more.`] : [])].join('\n');
  }

  async read(id) {
    const [path] = this.pathsOf([id]);
    const { text, more } = await this.open(path);
    return more ? `${text}\n\n(The rest is left out, because it is too long.)` : text;
  }

  #idOf(path) {
    for (const [id, known] of this.#paths) if (known === path) return id;
    const id = `file-${this.#paths.size + 1}`;
    this.#paths.set(id, path);
    return id;
  }

  pathsOf(ids) {
    return ids.map((id) => {
      if (!this.#paths.has(id)) throw new Error(`There is no ${id}. Look for the file with find_files first.`);
      return this.#paths.get(id);
    });
  }
}
