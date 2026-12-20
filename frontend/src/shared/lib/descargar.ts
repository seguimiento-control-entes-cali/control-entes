// Descarga en el navegador unos bytes ya armados (por ejemplo, un .xlsx).
export function descargarBytes(nombre: string, bytes: Uint8Array, tipo: string): void {
  const a = document.createElement('a');
  const url = URL.createObjectURL(new Blob([bytes.slice().buffer as ArrayBuffer], { type: tipo }));
  a.href = url;
  a.download = nombre;
  document.body.appendChild(a);
  a.click();
  a.remove();
  setTimeout(() => URL.revokeObjectURL(url), 60_000);
}
