import { describe, expect, it } from 'vitest';
import { withoutEmptyValues } from './projectManifest';

describe('withoutEmptyValues', () => {
  it('leaves out undefined, null, empty strings and empty lists', () => {
    expect(
      withoutEmptyValues({
        slug: 'intro',
        title: 'Introduction',
        short_title: undefined,
        description: '',
        thumbnail: null,
        tags: [],
        level: 1,
      }),
    ).toEqual({ slug: 'intro', title: 'Introduction', level: 1 });
  });
  it('keeps every value that says something, including zero and false', () => {
    const page = {
      title: 'Introduction',
      description: 'Where to start',
      tags: ['start'],
      level: 0,
      open_in_same_tab: false,
    };
    expect(withoutEmptyValues(page)).toEqual(page);
  });
});
