import * as XLSX from "xlsx";
import { parseImportWorkbook, type ImportSourceKey } from "../lib/import-parse";

type Request = { buffer: ArrayBuffer; header: number; id: string; key: ImportSourceKey };

self.onmessage = ({ data }: MessageEvent<Request>) => {
  try {
    const parsed = parseImportWorkbook(XLSX, data.buffer, data.key, data.header);
    self.postMessage({ id: data.id, ...parsed });
  } catch (error) {
    self.postMessage({ id: data.id, error: error instanceof Error ? error.message : "Não foi possível ler o arquivo." });
  }
};
