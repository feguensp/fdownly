// File endpoints that may have neither a filename suffix nor a MIME type
// when downloads.onCreated fires. Match exact hosts and file routes only.
const routes = new Map<string, RegExp>([
  ['github.com', /^\/[^/]+\/[^/]+\/(?:releases\/(?:latest\/)?download|archive)\/.+/],
  ['codeload.github.com', /^\/[^/]+\/[^/]+\/(?:legacy\.)?(?:zip|tar\.gz)\/.+/],
  ['release-assets.githubusercontent.com', /^\/github-production-release-asset\/\d+\/.+/],
  ['gitlab.com', /^\/(?:[^/]+\/){2,}-\/(?:archive\/[^/]+\/.+|releases\/[^/]+\/downloads\/.+)/],
  ['bitbucket.org', /^\/[^/]+\/[^/]+\/(?:downloads|get)\/.+/],
]);

export function isFileRoute(url: string): boolean {
  const { hostname, pathname } = new URL(url);
  return routes.get(hostname)?.test(pathname) ?? false;
}
