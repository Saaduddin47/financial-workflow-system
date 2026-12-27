import { api } from './client';

/** Opens a stored file through the temporary link that this API path returns. */
export async function openDocument(linkPath: string): Promise<void> {
  // Browsers block new tabs opened after a wait, so open one now and fill it in afterwards.
  const tab = window.open('', '_blank');
  try {
    const { url } = await api<{ url: string }>(linkPath);
    if (!tab) {
      window.location.assign(url);
      return;
    }
    tab.opener = null;
    tab.location.replace(url);
  } catch (error) {
    tab?.close();
    throw error;
  }
}
