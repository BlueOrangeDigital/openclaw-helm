export interface DriveFile {
  id: string;
  name: string;
  mimeType: string;
  modifiedTime: string;
  size?: string;
}

export interface DriveApiClient {
  listFiles(folderId: string, accessToken: string): Promise<DriveFile[]>;
  exportFile(
    fileId: string,
    exportMimeType: string,
    accessToken: string,
  ): Promise<string>;
  downloadFile(fileId: string, accessToken: string): Promise<string>;
}

const DRIVE_FILES_URL = "https://www.googleapis.com/drive/v3/files";

export class DriveApiClientImpl implements DriveApiClient {
  async listFiles(folderId: string, accessToken: string): Promise<DriveFile[]> {
    const query = `'${folderId}'+in+parents+and+trashed=false`;
    const fields = "files(id,name,mimeType,modifiedTime,size)";
    const url = `${DRIVE_FILES_URL}?q=${query}&fields=${fields}&pageSize=500`;

    const response = await fetch(url, {
      headers: { Authorization: `Bearer ${accessToken}` },
    });

    if (!response.ok) {
      throw new Error(`Drive API error: ${response.status}`);
    }

    const data = (await response.json()) as { files: DriveFile[] };
    return data.files ?? [];
  }

  async exportFile(
    fileId: string,
    exportMimeType: string,
    accessToken: string,
  ): Promise<string> {
    const url = `${DRIVE_FILES_URL}/${fileId}/export?mimeType=${encodeURIComponent(exportMimeType)}`;

    const response = await fetch(url, {
      headers: { Authorization: `Bearer ${accessToken}` },
    });

    if (!response.ok) {
      throw new Error(`Drive API error: ${response.status}`);
    }

    return response.text();
  }

  async downloadFile(fileId: string, accessToken: string): Promise<string> {
    const url = `${DRIVE_FILES_URL}/${fileId}?alt=media`;

    const response = await fetch(url, {
      headers: { Authorization: `Bearer ${accessToken}` },
    });

    if (!response.ok) {
      throw new Error(`Drive API error: ${response.status}`);
    }

    return response.text();
  }
}
