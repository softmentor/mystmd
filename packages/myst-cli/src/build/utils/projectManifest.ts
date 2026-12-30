import type { SiteManifest } from 'myst-config';
import { castSession } from '../../session/cache.js';
import type { ISession } from '../../session/types.js';
import { selectors } from '../../store/index.js';
import { fileTitle } from '../../utils/fileInfo.js';
import type { PageFrontmatter } from 'myst-frontmatter';

export type ManifestProject = Required<SiteManifest>['projects'][0];

/**
 * Leave out the entries of a page that say nothing: `undefined`, `null`, `''` and `[]`.
 *
 * Every page of a site is sent the list of all its pages, so a key that most
 * pages leave empty (`description`, `thumbnail`, `banner`, `tags`...) costs its
 * name once per page, on every page.
 */
export function withoutEmptyValues<T extends Record<string, unknown>>(
  item: T,
): { [K in keyof T]: Exclude<T[K], null> } {
  const isEmpty = (value: unknown) =>
    value == null || value === '' || (Array.isArray(value) && value.length === 0);
  return Object.fromEntries(Object.entries(item).filter(([, value]) => !isEmpty(value))) as {
    [K in keyof T]: Exclude<T[K], null>;
  };
}

export async function manifestPagesFromProject(session: ISession, projectPath: string) {
  const state = session.store.getState();
  const proj = selectors.selectLocalProject(state, projectPath);
  if (!proj) return [];
  const cache = castSession(session);
  const pages = await Promise.all(
    proj.pages.map(async (tocEntry) => {
      if ('hidden' in tocEntry && tocEntry.hidden) return null; // skip hidden pages
      if ('file' in tocEntry) {
        // fileInfo has metadata about the file taken from the toc and file frontmatter
        const fileInfo = selectors.selectFileInfo(state, tocEntry.file);
        const { slug, level, file } = tocEntry;
        const { frontmatter } = cache.$getMdast(file)?.post ?? {};
        const projectPage: ManifestProject['pages'][0] = withoutEmptyValues({
          slug,
          // Choose title and short_title based on hierarchy of metadata
          title: fileInfo.title ?? fileTitle(tocEntry.file),
          short_title: tocEntry.title ?? fileInfo.short_title,
          // Everything else we pull from fileInfo
          description: fileInfo.description,
          date: fileInfo.date,
          thumbnail: fileInfo.thumbnail,
          thumbnailOptimized: fileInfo.thumbnailOptimized,
          banner: fileInfo.banner,
          bannerOptimized: fileInfo.bannerOptimized,
          tags: fileInfo.tags,
          level,
          enumerator: frontmatter?.enumerator,
        });
        return projectPage;
      }
      if ('url' in tocEntry) {
        const { title, url, open_in_same_tab, level } = tocEntry;
        const externalURL: ManifestProject['pages'][0] = {
          title,
          url,
          open_in_same_tab,
          level,
        };
        return externalURL;
      }
      // Not a file or URL, probably a sub-entry; try and bubble down
      return { ...tocEntry };
    }),
  );
  return pages?.filter((p) => p !== null);
}

export function manifestTitleFromProject(session: ISession, projectPath: string) {
  const state = session.store.getState();
  const projConfig = selectors.selectLocalProjectConfig(state, projectPath);
  if (projConfig?.title) return projConfig.title;
  const proj = selectors.selectLocalProject(state, projectPath);
  if (!proj) return 'Untitled';
  const projectFileInfo = selectors.selectFileInfo(session.store.getState(), proj.file);
  return projectFileInfo.title || proj.index || 'Untitled';
}

export function indexFrontmatterFromProject(
  session: ISession,
  projectPath: string,
): PageFrontmatter {
  const state = session.store.getState();
  const cache = castSession(session);
  const proj = selectors.selectLocalProject(state, projectPath);
  if (!proj) return {};
  const { file } = proj;
  const { frontmatter } = cache.$getMdast(file)?.post ?? {};
  return frontmatter ?? {};
}
