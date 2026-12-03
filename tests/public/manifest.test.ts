import { readFileSync } from 'node:fs';
import { describe, expect, it } from 'vitest';
import { TRACKED_HOSTS, type Site } from '../../src/intent/hosts';

type JsonObject = Record<string, unknown>;

function isObject(value: unknown): value is JsonObject {
  return typeof value === 'object' && value !== null && !Array.isArray(value);
}

function readJson(relativePath: string): JsonObject {
  const text = readFileSync(new URL(relativePath, import.meta.url), 'utf8');
  const parsed: unknown = JSON.parse(text);
  if (!isObject(parsed)) throw new Error(`${relativePath} is not a JSON object`);
  return parsed;
}

function asObject(value: unknown, label: string): JsonObject {
  if (!isObject(value)) throw new Error(`${label} is not an object`);
  return value;
}

function asStrings(value: unknown, label: string): string[] {
  if (!Array.isArray(value) || !value.every((item) => typeof item === 'string')) {
    throw new Error(`${label} is not a list of strings`);
  }
  return value;
}

const manifest = readJson('../../public/manifest.json');
const pkg = readJson('../../package.json');

const entries = (() => {
  const list = manifest['content_scripts'];
  if (!Array.isArray(list)) throw new Error('content_scripts is not a list');
  return list.map((entry, i) => asObject(entry, `content_scripts[${i}]`));
})();

/** The content-script entry that serves each Site. */
const ENTRY_FOR_SITE: Readonly<Record<Site, string>> = {
  youtube: 'content/tv.js',
  x: 'content/phone.js',
  instagram: 'content/phone.js',
};

function entryFor(script: string): JsonObject {
  const found = entries.find((entry) => asStrings(entry['js'], 'js').includes(script));
  if (found === undefined) throw new Error(`no content_scripts entry for ${script}`);
  return found;
}

describe('public/manifest.json', () => {
  it('declares Manifest V3, the name, the package version and Chrome 120', () => {
    expect(manifest['manifest_version']).toBe(3);
    expect(manifest['name']).toBe('Bad Reception');
    expect(typeof pkg['version']).toBe('string');
    expect(manifest['version']).toBe(pkg['version']);
    expect(manifest['minimum_chrome_version']).toBe('120');
  });

  it('asks for exactly the storage and alarms permissions', () => {
    expect(manifest['permissions']).toEqual(['storage', 'alarms']);
  });

  it.each([
    'host_permissions',
    'optional_permissions',
    'optional_host_permissions',
    'externally_connectable',
    'web_accessible_resources',
    'content_security_policy',
  ])('has no %s key', (key) => {
    expect(Object.hasOwn(manifest, key)).toBe(false);
  });

  it('declares the service worker as an ES module and no popup', () => {
    const background = asObject(manifest['background'], 'background');
    expect(background['service_worker']).toBe('service-worker.js');
    expect(background['type']).toBe('module');
    const action = asObject(manifest['action'], 'action');
    expect(Object.hasOwn(action, 'default_popup')).toBe(false);
    expect(action['default_title']).toBe('Bad Reception');
  });

  it('matches exactly the tracked hosts, each in the entry for its Site', () => {
    expect(entries).toHaveLength(2);
    const allMatches = entries.flatMap((entry) => asStrings(entry['matches'], 'matches'));
    const expected = [...TRACKED_HOSTS.keys()].map((host) => `*://${host}/*`);
    expect([...allMatches].sort()).toEqual([...expected].sort());
    for (const [host, site] of TRACKED_HOSTS) {
      const matches = asStrings(entryFor(ENTRY_FOR_SITE[site])['matches'], 'matches');
      expect(matches, `${host} belongs to ${site}`).toContain(`*://${host}/*`);
    }
  });

  it('runs both content scripts in the top frame at document_idle', () => {
    for (const entry of entries) {
      expect(entry['all_frames']).toBe(false);
      expect(entry['run_at']).toBe('document_idle');
    }
  });

  it('declares the four icon sizes in icons and action.default_icon', () => {
    const expected = {
      '16': 'icons/icon-16.png',
      '32': 'icons/icon-32.png',
      '48': 'icons/icon-48.png',
      '128': 'icons/icon-128.png',
    };
    expect(manifest['icons']).toEqual(expected);
    expect(asObject(manifest['action'], 'action')['default_icon']).toEqual(expected);
  });
});
