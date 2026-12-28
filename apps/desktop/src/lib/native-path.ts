/** Windows paths with `\` only; paths of other systems unchanged. */
export function nativePath(path: string): string {
  return /^([a-z]:|\\\\)/i.test(path) ? path.replace(/\//g, "\\") : path;
}

/** `path` with a leading `~` replaced by the home folder. */
export function expandHome(path: string, home: string): string {
  if (!/^~(?=[\\/]|$)/.test(path)) return nativePath(path);
  return nativePath(home.replace(/[\\/]+$/, "") + path.slice(1));
}

/** The folder `name` inside `folder`, with the separator of its system. */
export function joinFolder(folder: string, name: string): string {
  return nativePath(`${folder.replace(/[\\/]+$/, "")}/${name}`);
}
