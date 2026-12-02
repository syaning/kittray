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
  "pdf-pages":
    "kittray pdf-pages merge --input a.pdf --input b.pdf --output combined.pdf",
  "pdf-images":
    "kittray pdf-images to-images --input document.pdf --set pages=1-3 --format png --output pages.zip",
  "pdf-text":
    "kittray pdf-text --input document.pdf --set pages=all --output text.txt",
  "pdf-info": "kittray pdf-info --input document.pdf",
  "pdf-metadata":
    "kittray pdf-metadata edit --input document.pdf --set title=Report --output report.pdf",
  "pdf-compress":
    "kittray pdf-compress --input document.pdf --output optimized.pdf",
  "pdf-security":
    "kittray pdf-security encrypt --input document.pdf --new-password-file password.txt --output protected.pdf",
  "data-convert": `kittray data-convert --text '{"name":"kittray"}' --set from=json --set to=yaml`,
};
