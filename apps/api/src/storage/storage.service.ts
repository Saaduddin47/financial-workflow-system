export const LINK_SECONDS = 60;

/** Private document storage. Which service is behind it depends on where the app runs. */
export abstract class StorageService {
  abstract put(key: string, body: Buffer, contentType: string): Promise<void>;
  abstract delete(key: string): Promise<void>;
  /** Anyone holding the link can open the file until it expires, so check access first. */
  abstract link(key: string, fileName: string, contentType: string): Promise<string>;
}
