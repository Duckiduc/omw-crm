import { env } from "../config/env.ts";

export const filesDir = `${env.uploadsDir}/files`;
export const photosDir = `${env.uploadsDir}/contacts`;

export async function storeFile(dir: string, name: string, file: File): Promise<void> {
  await Deno.mkdir(dir, { recursive: true });
  await Deno.writeFile(`${dir}/${name}`, file.stream());
}

/** Called after the database change is saved. A file already gone is fine. */
export async function deleteStoredFiles(names: string[], dir = filesDir): Promise<void> {
  for (const name of names) await Deno.remove(`${dir}/${name}`).catch(() => {});
}
