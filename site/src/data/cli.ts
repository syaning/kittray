export const quote = (text: string) => `'${text.replace(/'/g, `'\\''`)}'`;
export const examples: Record<string, string> = {
  timestamp:
    "kittray timestamp from-unix --text 0 --unit ms --to-tz Asia/Shanghai",
  json: `kittray json format --text '{"project":"kittray","ready":true}'`,
  base64: "printf '%s' 'hello' | kittray base64 encode",
  hash: "kittray hash sha256 --input archive.zip",
  qr: "kittray qr text --text 'https://example.com' --format png --output qr.png",
  regex: "kittray regex match --text 'hello 123' --set 'pattern=\\d+'",
  calculator: "kittray calculator --text '0.1 + 0.2'",
  "image-convert":
    "kittray image-convert --input photo.png --format jpeg --set 'background=\"#ffffff\"' --output photo.jpg",
  "image-compress":
    "kittray image-compress --input photo.png --format png --set compression=best --output smaller.png",
  "image-icon":
    "kittray image-icon --input logo.png --set sizes=16,32,48,128,256 --output logo.ico",
  "data-convert": `kittray data-convert --text '{"name":"kittray"}' --set from=json --set to=yaml`,
};
