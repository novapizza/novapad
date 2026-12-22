// The part of adm-zip NovaPad uses (the package ships no types).
declare module 'adm-zip' {
  interface IZipEntry {
    entryName: string
    isDirectory: boolean
    header: { method: number; size: number }
    getCompressedData(): Buffer
  }
  class AdmZip {
    constructor(input?: string | Buffer)
    getEntry(name: string): IZipEntry | null
    getEntries(): IZipEntry[]
    addFile(name: string, data: Buffer): void
    toBuffer(): Buffer
    extractAllTo(target: string, overwrite?: boolean): void
  }
  export = AdmZip
}
