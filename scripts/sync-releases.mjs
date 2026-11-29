import { mkdirSync, readFileSync, writeFileSync, existsSync } from "node:fs";
import { resolve } from "node:path";
import { fileURLToPath } from "node:url";

export function publicReleases(input, repository = "syaning/kittray") {
  if (!Array.isArray(input))
    throw new Error("GitHub returned an invalid releases response");
  const githubPrefix = `https://github.com/${repository}/releases/`;
  return input
    .filter(
      (release) =>
        !release.draft &&
        !release.prerelease &&
        typeof release.tag_name === "string" &&
        /^v?\d+\.\d+\.\d+$/.test(release.tag_name) &&
        release.html_url?.startsWith(githubPrefix),
    )
    .map((release) => ({
      tag: release.tag_name,
      name: typeof release.name === "string" ? release.name : release.tag_name,
      url: release.html_url,
      publishedAt: release.published_at,
      body: typeof release.body === "string" ? release.body : "",
      assets: (Array.isArray(release.assets) ? release.assets : [])
        .filter(
          (asset) =>
            asset.state === "uploaded" &&
            typeof asset.name === "string" &&
            asset.browser_download_url?.startsWith(
              `${githubPrefix}download/`,
            ) &&
            Number.isSafeInteger(asset.size) &&
            asset.size >= 0,
        )
        .map((asset) => ({
          name: asset.name,
          url: asset.browser_download_url,
          bytes: asset.size,
        })),
    }))
    .sort((a, b) => {
      const left = a.tag.replace(/^v/, "").split(".").map(Number);
      const right = b.tag.replace(/^v/, "").split(".").map(Number);
      return right[0] - left[0] || right[1] - left[1] || right[2] - left[2];
    });
}

async function main() {
  const root = resolve(import.meta.dirname, "..");
  const output = resolve(root, "site/src/generated/releases.json");
  const repository =
    process.env.KITTRAY_RELEASE_REPOSITORY || "syaning/kittray";
  if (!/^[\w.-]+\/[\w.-]+$/.test(repository))
    throw new Error("Invalid GitHub repository name");
  mkdirSync(resolve(root, "site/src/generated"), { recursive: true });
  let releases;
  try {
    const headers = {
      Accept: "application/vnd.github+json",
      "X-GitHub-Api-Version": "2022-11-28",
      "User-Agent": "kittray-site-build",
    };
    if (process.env.GITHUB_TOKEN)
      headers.Authorization = `Bearer ${process.env.GITHUB_TOKEN}`;
    const response = await fetch(
      `https://api.github.com/repos/${repository}/releases?per_page=30`,
      { headers, signal: AbortSignal.timeout(15000) },
    );
    if (!response.ok)
      throw new Error(
        `GitHub releases request failed: HTTP ${response.status}`,
      );
    releases = publicReleases(await response.json(), repository);
    writeFileSync(
      output,
      JSON.stringify(
        { repository, fetchedAt: new Date().toISOString(), releases },
        null,
        2,
      ) + "\n",
    );
    console.log(
      `Website release data: ${releases.length} published stable releases`,
    );
  } catch (error) {
    if (process.env.REQUIRE_FRESH_RELEASES === "true") throw error;
    if (!existsSync(output))
      writeFileSync(
        output,
        JSON.stringify({ repository, fetchedAt: null, releases: [] }, null, 2) +
          "\n",
      );
    else JSON.parse(readFileSync(output, "utf8"));
    console.warn(
      `${error.message}. Keeping cached release data; download buttons only use verified assets.`,
    );
  }
}
if (
  process.argv[1] &&
  resolve(process.argv[1]) === fileURLToPath(import.meta.url)
)
  await main();
