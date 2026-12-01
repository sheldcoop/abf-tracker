/** Saves text as a file the browser downloads (JSON backup in Settings). Excel/CSV exports use the original exporter. */
export type Cell = string | number | boolean | null | undefined;

export function download(content: string, filename: string, type = "text/plain") {
  const url = URL.createObjectURL(new Blob([content], { type }));
  const a = document.createElement("a");
  a.href = url;
  a.download = filename;
  document.body.appendChild(a);
  a.click();
  a.remove();
  URL.revokeObjectURL(url);
}
