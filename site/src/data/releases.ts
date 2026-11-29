import data from "../generated/releases.json";

export type ReleaseAsset = { name: string; url: string; bytes: number };
export type Release = {
  tag: string;
  name: string;
  url: string;
  publishedAt: string;
  body: string;
  assets: ReleaseAsset[];
};
export const releases = data.releases as Release[];
export const latest = releases[0];
export const size = (bytes: number) => `${(bytes / 1024 / 1024).toFixed(1)} MB`;
export const date = (value: string) =>
  new Date(value).toLocaleDateString("en-US", {
    year: "numeric",
    month: "long",
    day: "numeric",
    timeZone: "UTC",
  });
