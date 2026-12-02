import { desktop, toBase64 } from "./runtime";

export async function saveBlob(blob: Blob, name: string): Promise<void> {
  if (desktop) {
    const { invoke } = await import("@tauri-apps/api/core");
    await invoke("save_output", {
      name,
      text: "",
      binary: toBase64(await blob.arrayBuffer()),
    });
  } else {
    const url = URL.createObjectURL(blob),
      link = document.createElement("a");
    link.href = url;
    link.download = name;
    link.click();
    setTimeout(() => URL.revokeObjectURL(url), 5000);
  }
}
