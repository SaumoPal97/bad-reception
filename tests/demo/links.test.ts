import { describe, expect, it } from 'vitest';
import { REPO_URL, isRepoUrl, pagesUrlFor } from '../../src/demo/links';
import { TRY_IT_URL } from '../../src/popup/try-it';

describe('REPO_URL and TRY_IT_URL', () => {
  it('REPO_URL is empty or a valid repository address (Requirement 5.1)', () => {
    // isRepoUrl accepts "", so this holds both before and after the address is set.
    expect(REPO_URL === '' || isRepoUrl(REPO_URL)).toBe(true);
    expect(isRepoUrl(REPO_URL)).toBe(true);
  });

  it('TRY_IT_URL is the Pages address for REPO_URL (Requirement 5.2)', () => {
    expect(TRY_IT_URL).toBe(pagesUrlFor(REPO_URL));
  });
});

describe('isRepoUrl', () => {
  it('accepts the empty string', () => {
    expect(isRepoUrl('')).toBe(true);
  });

  it('accepts a repository address', () => {
    expect(isRepoUrl('https://github.com/Ghost-Owner/bad-reception')).toBe(true);
  });

  it('rejects a user site repository', () => {
    expect(isRepoUrl('https://github.com/a/a.github.io')).toBe(false);
    expect(isRepoUrl('https://github.com/Ab/aB.GitHub.io')).toBe(false);
  });

  it('rejects a trailing slash, query, fragment, http: and another host', () => {
    expect(isRepoUrl('https://github.com/owner/repo/')).toBe(false);
    expect(isRepoUrl('https://github.com/owner/repo?x=1')).toBe(false);
    expect(isRepoUrl('https://github.com/owner/repo#readme')).toBe(false);
    expect(isRepoUrl('http://github.com/owner/repo')).toBe(false);
    expect(isRepoUrl('https://gitlab.com/owner/repo')).toBe(false);
  });
});

describe('pagesUrlFor', () => {
  it('lower-cases the owner and keeps the repository name', () => {
    expect(pagesUrlFor('https://github.com/Ghost-Owner/bad-reception')).toBe(
      'https://ghost-owner.github.io/bad-reception/',
    );
    expect(pagesUrlFor('https://github.com/SaumoPal97/bad-reception')).toBe(
      'https://saumopal97.github.io/bad-reception/',
    );
  });

  it('gives "" for "" and for an invalid address', () => {
    expect(pagesUrlFor('')).toBe('');
    expect(pagesUrlFor('https://github.com/a/a.github.io')).toBe('');
  });
});
