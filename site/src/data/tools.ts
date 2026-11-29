import source from "../../../catalog.json";

type CatalogTool = {
  id: string;
  category: string;
  sample: string;
  secondary?: string;
  inputKind: string;
  operations: { id: string; label: string }[];
  options: { id: string; default: unknown; operations?: string[] }[];
};
export const categoryInfo = [
  {
    id: "datetime",
    name: "Date & time",
    description: "Timestamps, time zones, and schedules.",
    icon: "clock",
  },
  {
    id: "data",
    name: "Data formats",
    description: "Format, validate, and convert structured data.",
    icon: "data",
  },
  {
    id: "encoding",
    name: "Encoding",
    description: "Bytes, escapes, and text representations.",
    icon: "encoding",
  },
  {
    id: "checksum",
    name: "Digests & checksums",
    description: "Hashes, message authentication, and CRC.",
    icon: "shield",
  },
  {
    id: "text",
    name: "Text processing",
    description: "Clean up, compare, and transform text.",
    icon: "text",
  },
  {
    id: "generator",
    name: "Generators",
    description: "Identifiers, passwords, and sample data.",
    icon: "spark",
  },
  {
    id: "image",
    name: "Images & codes",
    description: "QR codes, barcodes, and image utilities.",
    icon: "image",
  },
  {
    id: "web",
    name: "Web & networking",
    description: "URLs, tokens, addresses, and protocols.",
    icon: "globe",
  },
  {
    id: "converter",
    name: "Conversion",
    description: "Units, colors, number bases, and expressions.",
    icon: "convert",
  },
  {
    id: "office",
    name: "Content & office",
    description: "Markdown, tables, typography, and currency.",
    icon: "office",
  },
];

// English website copy is keyed by the IDs in the shared runtime catalog.
const copy: Record<string, [string, string, string]> = {
  timestamp: [
    "Unix timestamps",
    "Convert Unix timestamps to readable dates, or turn a date into a timestamp, down to nanoseconds.",
    "Select seconds, milliseconds, microseconds, or nanoseconds explicitly. Ambiguous daylight-saving times and loss of precision require an explicit choice.",
  ],
  timezone: [
    "Time zones",
    "See the same instant in different IANA time zones, with the correct local UTC offset.",
    "Time-zone rules are bundled with the application. Nonexistent local times during daylight-saving transitions are rejected.",
  ],
  datecalc: [
    "Date calculations",
    "Add calendar units, compare two dates, and inspect calendar information.",
    "Calendar days and fixed durations have different behavior across daylight-saving transitions. Choose the unit appropriate to your calculation.",
  ],
  cron: [
    "Cron inspector",
    "Inspect a Cron expression and preview when it will run in a selected time zone.",
    "Choose the five-, six-, or seven-field dialect. Unix and year-inclusive modes use different weekday and day-matching semantics; full Quartz extensions are not supported.",
  ],
  json: [
    "JSON formatter",
    "Format, validate, minify, and explore JSON while keeping large integers and decimal precision intact.",
    "Duplicate object keys are rejected. Path lookup uses JSON Pointer, such as /users/0/name. Tree previews have a 1 MiB input limit.",
  ],
  yaml: [
    "YAML tools",
    "Format and validate YAML, inspect values, and work with multi-document files.",
    "Formatting may change the presentation of a document. Comments and original whitespace are not preserved as an editable syntax tree.",
  ],
  toml: [
    "TOML tools",
    "Check TOML configuration, format its structure, and inspect parsed fields.",
    "TOML has no null value and uses signed 64-bit integers. Date-time values are represented as strings when inspecting or converting them.",
  ],
  csv: [
    "CSV tools",
    "Preview delimited data, choose columns, and export a table with explicit header and delimiter settings.",
    "Quoted delimiters are supported. Duplicate header names and missing selected columns are rejected; fields remain strings.",
  ],
  "data-convert": [
    "Data format converter",
    "Move between JSON, YAML, TOML, and CSV with explicit source and destination formats.",
    "Conversion fails when the target cannot preserve a value. CSV output requires flat object rows, and unsupported numeric precision is never silently discarded.",
  ],
  base64: [
    "Base64 encoder",
    "Encode text or files, decode Base64, and switch between standard and URL-safe alphabets.",
    "Base64 is an encoding, not encryption. Binary decoding preserves the original bytes; CLI files and pipes support streaming.",
  ],
  "url-codec": [
    "URL encoder",
    "Encode or decode URL components and form data with explicit rules for spaces and plus signs.",
    "In form mode, a plus sign represents a space. Invalid percent escapes produce an error instead of silently changing the input.",
  ],
  hex: [
    "Hex encoder",
    "Turn bytes into hexadecimal text or restore the original data from a hex representation.",
    "Case and separators are presentation options. Non-UTF-8 decoded content remains available as a binary download.",
  ],
  unicode: [
    "Unicode escapes",
    "Encode and decode Unicode escape sequences, or inspect the code points in a string.",
    "Surrogate pairs are handled together, and unpaired surrogates are rejected. The tool does not silently normalize your text.",
  ],
  "html-entity": [
    "HTML entities",
    "Escape HTML-sensitive characters or restore text from HTML entity references.",
    "Entity encoding changes text representation. It does not sanitize an entire HTML document or make arbitrary markup safe to execute.",
  ],
  hash: [
    "File & text hashes",
    "Calculate MD5, SHA-256, or SHA-512 for text and files, and compare an expected digest.",
    "Large file hashing runs incrementally. MD5 is included for legacy compatibility; choose SHA-256 or SHA-512 for modern digest checks.",
  ],
  hmac: [
    "HMAC calculator",
    "Generate keyed SHA-256 or SHA-512 message authentication codes for text or bytes.",
    "Choose the key encoding explicitly. Keys stay in the current session, and an HMAC is not reversible encryption.",
  ],
  crc: [
    "CRC32 calculator",
    "Calculate named CRC32 variants and inspect the polynomial and initialization parameters.",
    "Different CRC variants can produce different results for identical bytes. Select the variant required by the receiving system.",
  ],
  "text-stats": [
    "Text statistics",
    "Count UTF-8 bytes, Unicode code points, graphemes, words, lines, and non-whitespace characters.",
    "A visible character may contain multiple code points. Word counts follow Unicode boundaries rather than language-specific linguistic segmentation.",
  ],
  lines: [
    "Line tools",
    "Deduplicate, sort, filter, number, join, split, and add prefixes or suffixes to lines.",
    "Deduplication preserves first-occurrence order. Line-based tools accept at most 100,000 lines; choose delimiters explicitly when splitting or joining.",
  ],
  case: [
    "Case converter",
    "Convert text between camelCase, PascalCase, snake_case, kebab-case, and common letter cases.",
    "Identifier styles use word boundaries inferred from the input. Review the result when abbreviations or language-specific capitalization matter.",
  ],
  whitespace: [
    "Whitespace tools",
    "Trim or collapse whitespace, convert tabs and spaces, normalize newlines, and inspect a byte-order mark.",
    "Each transformation is explicit. Newline conversion and whitespace cleanup can change file contents and therefore their checksums.",
  ],
  diff: [
    "Text diff",
    "Compare two pieces of text with line and inline highlighting, with optional whitespace handling.",
    "Comparison is limited to 256 KiB, 4,000 lines, and 4,096 bytes per line. Format long single-line JSON before comparing it.",
  ],
  regex: [
    "Regex playground",
    "Inspect matches and capture groups or preview replacements using Rust's regex engine.",
    "Lookaround and backreferences are not supported. Patterns are limited to 8 KiB, input to 5 MiB, with bounded capture output.",
  ],
  uuid: [
    "UUID generator",
    "Generate UUID v4 or v7 identifiers, individually or in batches.",
    "UUID v4 uses random data. UUID v7 also includes a time component and therefore needs a valid current-time context.",
  ],
  password: [
    "Password generator",
    "Create random passwords with the character classes and length you choose.",
    "Randomness comes from the platform's secure random source. Generated passwords remain in the current session and are not stored in history.",
  ],
  random: [
    "Random data",
    "Generate bounded integers or custom-character strings, with optional unique results.",
    "Requests for more unique values than the range can contain are rejected. Very dense unique string requests are also bounded.",
  ],
  placeholder: [
    "Placeholder text",
    "Generate English or Chinese placeholder paragraphs, with an optional Markdown representation.",
    "This generates sample content, not factual material. Paragraph length and batch size are bounded.",
  ],
  qr: [
    "QR code generator",
    "Create a QR code from text or a URL, or use the Wi-Fi template, then export PNG or SVG.",
    "Everything is encoded locally. A QR code does not conceal its contents; Wi-Fi templates contain the network credentials you provide.",
  ],
  "qr-read": [
    "QR code reader",
    "Read one or more QR codes from an image on your device.",
    "The image is decoded locally. A clear image with an intact quiet zone improves recognition; decoded links are not opened automatically.",
  ],
  barcode: [
    "Barcode generator",
    "Generate Code128 B, EAN13, or Code39 barcodes with configurable dimensions.",
    "Select the symbology your scanner expects. Input validation depends on the selected type, and content is limited to 128 bytes.",
  ],
  "image-resize": [
    "Image dimensions",
    "Resize, crop, rotate, or inspect an image without uploading it.",
    "Output dimensions and pixel counts are bounded. GIF input uses its first frame, and rotations use right-angle increments.",
  ],
  "image-convert": [
    "Image converter",
    "Convert a supported image into PNG, JPEG, WebP, or BMP locally.",
    "WebP output is lossless. The quality setting applies to JPEG. Animated image export is not included in this release.",
  ],
  url: [
    "URL inspector",
    "Parse URLs, inspect query parameters, and rebuild components while preserving repeated query keys.",
    "Query values are represented as ordered key/value pairs. This is a local parser and does not fetch the URL you enter.",
  ],
  jwt: [
    "JWT inspector",
    "Inspect a JSON Web Token's header, payload, and timestamp claims.",
    "Decoding does not verify a signature or establish that a token is trustworthy. Signature verification is not performed.",
  ],
  ip: [
    "IP & CIDR",
    "Inspect IPv4 or IPv6 networks, address ranges, counts, and numeric representations.",
    "The calculation is local and does not scan a network or perform DNS lookups. Large IPv6 address counts are represented without losing integer precision.",
  ],
  "http-status": [
    "HTTP status codes",
    "Look up HTTP response codes and their meanings without a network request.",
    "This is an offline reference. It does not make an HTTP request or diagnose a remote server.",
  ],
  mime: [
    "MIME types",
    "Find MIME types and file extensions using the bundled offline reference.",
    "An extension lookup does not inspect the bytes in a file. Check actual content when the distinction matters.",
  ],
  radix: [
    "Number bases",
    "Convert integers between binary, octal, decimal, and hexadecimal with signed-width checks.",
    "Choose the bit width and signedness explicitly. Values outside the configured representation produce an overflow error.",
  ],
  storage: [
    "Storage sizes",
    "Convert storage quantities between decimal and binary units.",
    "Decimal units use powers of 1,000; binary units use powers of 1,024. The unit choice is explicit.",
  ],
  units: [
    "Unit converter",
    "Convert length, mass, area, volume, temperature, and duration with decimal arithmetic.",
    "Units from different physical dimensions cannot be mixed. Out-of-range temperatures and arithmetic overflow are rejected.",
  ],
  color: [
    "Color converter",
    "Translate HEX, RGB, and HSL color values, including alpha.",
    "RGB accepts values from 0 to 255. HSL percentages and alpha have explicit bounds; this does not convert between color profiles.",
  ],
  calculator: [
    "Decimal calculator",
    "Evaluate decimal expressions with precedence, functions, and explicit precision.",
    "The parser accepts a restricted expression grammar. It never executes arbitrary code, and division by zero or unsupported expressions produce errors.",
  ],
  markdown: [
    "Markdown preview",
    "Write Markdown and preview sanitized HTML with tables and task lists.",
    "Scripts, embedded executable content, and remote media are removed from the preview. This keeps previewing local and predictable.",
  ],
  table: [
    "Markdown tables",
    "Turn delimited rows into readable Markdown tables with configurable alignment.",
    "Choose a delimiter and whether the first row is a header. Cell separators are escaped for Markdown output.",
  ],
  chinese: [
    "Chinese typography",
    "Adjust Chinese/Latin spacing, character width, and punctuation with a before-and-after preview.",
    "These are explicit text transformations. Review proper names, technical identifiers, and punctuation before replacing the original.",
  ],
  money: [
    "Uppercase RMB",
    "Convert decimal amounts into Chinese uppercase RMB notation with a clear rounding policy.",
    "Amounts support up to 16 integer digits and two decimal places. Extra fractional digits require an explicit half-up rounding choice.",
  ],
};

export const humanize = (id: string) =>
  id
    .replace(/([a-z])([A-Z])/g, "$1 $2")
    .replace(/-/g, " ")
    .replace(/^./, (c) => c.toUpperCase());
const quote = (text: string) => `'${text.replace(/'/g, `'\\''`)}'`;
const examples: Record<string, string> = {
  timestamp:
    "kittray timestamp from-unix --text 0 --unit ms --to-tz Asia/Shanghai",
  json: `kittray json format --text '{"project":"kittray","ready":true}'`,
  base64: "printf '%s' 'hello' | kittray base64 encode",
  hash: "kittray hash sha256 --input archive.zip",
  qr: "kittray qr text --text 'https://example.com' --format png --output qr.png",
  regex: "kittray regex match --text 'hello 123' --set 'pattern=\\d+'",
  calculator: "kittray calculator --text '0.1 + 0.2'",
  "data-convert": `kittray data-convert --text '{"name":"kittray"}' --set from=json --set to=yaml`,
};

export const tools = (source.tools as unknown as CatalogTool[]).map((tool) => {
  const info = copy[tool.id];
  if (!info) throw new Error(`Missing English website copy for ${tool.id}`);
  const category = categoryInfo.find(
    (category) => category.id === tool.category,
  );
  if (!category) throw new Error(`Missing category for ${tool.id}`);
  const input =
    tool.inputKind === "image"
      ? " --input image.png"
      : tool.inputKind === "none"
        ? ""
        : ` --text ${quote(tool.sample)}`;
  const secondary =
    tool.secondary && ["diff", "timezone", "datecalc", "url"].includes(tool.id)
      ? ` --secondary ${quote(tool.secondary)}`
      : "";
  return {
    ...tool,
    name: info[0],
    description: info[1],
    note: info[2],
    categoryInfo: category,
    cli:
      examples[tool.id] ||
      `kittray ${tool.id} ${tool.operations[0].id}${input}${secondary}`,
  };
});
export const categories = categoryInfo.map((category) => ({
  ...category,
  tools: tools.filter((tool) => tool.category === category.id),
}));
export const operationCount = tools.reduce(
  (total, tool) => total + tool.operations.length,
  0,
);
export const featured = [
  "json",
  "base64",
  "hash",
  "qr",
  "timestamp",
  "regex",
].map((id) => tools.find((tool) => tool.id === id)!);
