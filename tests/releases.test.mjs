import test from "node:test";
import assert from "node:assert/strict";
import { publicReleases } from "../scripts/sync-releases.mjs";

const fixture = {
  tag_name: "v0.1.0",
  name: "kittray v0.1.0",
  draft: false,
  prerelease: false,
  html_url: "https://github.com/syaning/kittray/releases/tag/v0.1.0",
  published_at: "2026-11-29T00:00:00Z",
  body: "First release",
  assets: [
    {
      name: "kittray.dmg",
      size: 1234,
      state: "uploaded",
      browser_download_url:
        "https://github.com/syaning/kittray/releases/download/v0.1.0/kittray.dmg",
    },
  ],
};
test("only published stable releases become public download data", () => {
  const releases = publicReleases([
    fixture,
    { ...fixture, draft: true },
    { ...fixture, prerelease: true },
    { ...fixture, tag_name: "nightly" },
  ]);
  assert.equal(releases.length, 1);
  assert.equal(
    releases[0].assets[0].url,
    fixture.assets[0].browser_download_url,
  );
});
test("unuploaded, invalid-sized, and off-site assets cannot become download links", () => {
  const asset = fixture.assets[0];
  const releases = publicReleases([
    {
      ...fixture,
      assets: [
        asset,
        { ...asset, state: "new" },
        { ...asset, size: -1 },
        { ...asset, browser_download_url: "https://example.com/kittray.dmg" },
      ],
    },
  ]);
  assert.equal(releases[0].assets.length, 1);
  assert.deepEqual(publicReleases([]), []);
  assert.throws(() => publicReleases({ message: "API error" }));
});

test("the newest stable version stays first even when an older branch publishes later", () => {
  const releases = publicReleases([
    fixture,
    { ...fixture, tag_name: "v0.10.0" },
    { ...fixture, tag_name: "v0.2.0" },
  ]);
  assert.deepEqual(
    releases.map((release) => release.tag),
    ["v0.10.0", "v0.2.0", "v0.1.0"],
  );
});
