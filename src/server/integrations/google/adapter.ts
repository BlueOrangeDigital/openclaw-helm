import { BaseAdapter, ToolDefinition } from "../base-adapter";

export class GoogleWorkspaceAdapter extends BaseAdapter {
  readonly name = "google";

  private getHeaders(credentials: Record<string, string>) {
    return {
      Authorization: `Bearer ${credentials.accessToken}`,
      "Content-Type": "application/json",
    };
  }

  async healthCheck(credentials: Record<string, string>): Promise<boolean> {
    try {
      const response = await fetch(
        "https://www.googleapis.com/drive/v3/about?fields=user",
        { headers: this.getHeaders(credentials) },
      );
      return response.ok;
    } catch {
      return false;
    }
  }

  async callTool(method: string, params: Record<string, unknown>, credentials?: Record<string, string>): Promise<unknown> {
    const creds = credentials ?? {};
    switch (method) {
      case "createDoc":
        return this.createDoc(params.title as string, params.content as string, creds);
      case "updateDoc":
        return this.updateDoc(params.docId as string, params.content as string, creds);
      case "shareDoc":
        return this.shareDoc(params.docId as string, params.email as string, creds);
      case "createSheet":
        return this.createSheet(
          params.title as string,
          params.data as unknown[][],
          creds,
        );
      case "updateSheet":
        return this.updateSheet(
          params.sheetId as string,
          params.range as string,
          params.data as unknown[][],
          creds,
        );
      case "uploadToDrive":
        return this.uploadToDrive(
          params.folderId as string,
          params.file as Record<string, unknown>,
          creds,
        );
      case "listDriveFolder":
        return this.listDriveFolder(params.folderId as string, creds);
      default:
        throw new Error(`Unknown method: ${method}`);
    }
  }

  getAvailableTools(): ToolDefinition[] {
    return [
      {
        name: "createDoc",
        description: "Create a new Google Doc",
        inputSchema: {
          type: "object",
          properties: {
            title: { type: "string", description: "Document title" },
            content: { type: "string", description: "Document content" },
          },
          required: ["title", "content"],
        },
      },
      {
        name: "updateDoc",
        description: "Update an existing Google Doc",
        inputSchema: {
          type: "object",
          properties: {
            docId: { type: "string", description: "Document ID" },
            content: { type: "string", description: "New content" },
          },
          required: ["docId", "content"],
        },
      },
      {
        name: "shareDoc",
        description: "Share a Google Doc with an email address",
        inputSchema: {
          type: "object",
          properties: {
            docId: { type: "string", description: "Document ID" },
            email: { type: "string", description: "Email to share with" },
          },
          required: ["docId", "email"],
        },
      },
      {
        name: "createSheet",
        description: "Create a new Google Sheet",
        inputSchema: {
          type: "object",
          properties: {
            title: { type: "string", description: "Spreadsheet title" },
            data: { type: "array", description: "Initial data rows" },
          },
          required: ["title", "data"],
        },
      },
      {
        name: "updateSheet",
        description: "Update data in a Google Sheet",
        inputSchema: {
          type: "object",
          properties: {
            sheetId: { type: "string", description: "Spreadsheet ID" },
            range: { type: "string", description: "Cell range (e.g. A1:C3)" },
            data: { type: "array", description: "Data rows" },
          },
          required: ["sheetId", "range", "data"],
        },
      },
      {
        name: "uploadToDrive",
        description: "Upload a file to Google Drive",
        inputSchema: {
          type: "object",
          properties: {
            folderId: { type: "string", description: "Target folder ID" },
            file: { type: "object", description: "File metadata and content" },
          },
          required: ["folderId", "file"],
        },
      },
      {
        name: "listDriveFolder",
        description: "List files in a Google Drive folder",
        inputSchema: {
          type: "object",
          properties: {
            folderId: { type: "string", description: "Folder ID" },
          },
          required: ["folderId"],
        },
      },
    ];
  }

  private async createDoc(title: string, content: string, credentials: Record<string, string>): Promise<unknown> {
    const response = await fetch("https://docs.googleapis.com/v1/documents", {
      method: "POST",
      headers: this.getHeaders(credentials),
      body: JSON.stringify({ title }),
    });
    if (!response.ok) throw new Error(`Google API error: ${response.status}`);
    const doc = (await response.json()) as { documentId: string };

    // Insert content into the created doc
    await fetch(
      `https://docs.googleapis.com/v1/documents/${doc.documentId}:batchUpdate`,
      {
        method: "POST",
        headers: this.getHeaders(credentials),
        body: JSON.stringify({
          requests: [
            {
              insertText: {
                location: { index: 1 },
                text: content,
              },
            },
          ],
        }),
      },
    );

    return doc;
  }

  private async updateDoc(docId: string, content: string, credentials: Record<string, string>): Promise<unknown> {
    const response = await fetch(
      `https://docs.googleapis.com/v1/documents/${docId}:batchUpdate`,
      {
        method: "POST",
        headers: this.getHeaders(credentials),
        body: JSON.stringify({
          requests: [
            {
              insertText: {
                location: { index: 1 },
                text: content,
              },
            },
          ],
        }),
      },
    );
    if (!response.ok) throw new Error(`Google API error: ${response.status}`);
    return response.json();
  }

  private async shareDoc(docId: string, email: string, credentials: Record<string, string>): Promise<unknown> {
    const response = await fetch(
      `https://www.googleapis.com/drive/v3/files/${docId}/permissions`,
      {
        method: "POST",
        headers: this.getHeaders(credentials),
        body: JSON.stringify({
          type: "user",
          role: "writer",
          emailAddress: email,
        }),
      },
    );
    if (!response.ok) throw new Error(`Google API error: ${response.status}`);
    return response.json();
  }

  private async createSheet(title: string, data: unknown[][], credentials: Record<string, string>): Promise<unknown> {
    const response = await fetch("https://sheets.googleapis.com/v4/spreadsheets", {
      method: "POST",
      headers: this.getHeaders(credentials),
      body: JSON.stringify({
        properties: { title },
        sheets: [
          {
            data: [
              {
                rowData: data.map((row) => ({
                  values: (row as unknown[]).map((cell) => ({
                    userEnteredValue: { stringValue: String(cell) },
                  })),
                })),
              },
            ],
          },
        ],
      }),
    });
    if (!response.ok) throw new Error(`Google API error: ${response.status}`);
    return response.json();
  }

  private async updateSheet(
    sheetId: string,
    range: string,
    data: unknown[][],
    credentials: Record<string, string>,
  ): Promise<unknown> {
    const response = await fetch(
      `https://sheets.googleapis.com/v4/spreadsheets/${sheetId}/values/${range}?valueInputOption=USER_ENTERED`,
      {
        method: "PUT",
        headers: this.getHeaders(credentials),
        body: JSON.stringify({ values: data }),
      },
    );
    if (!response.ok) throw new Error(`Google API error: ${response.status}`);
    return response.json();
  }

  private async uploadToDrive(
    folderId: string,
    file: Record<string, unknown>,
    credentials: Record<string, string>,
  ): Promise<unknown> {
    const response = await fetch(
      "https://www.googleapis.com/upload/drive/v3/files?uploadType=multipart",
      {
        method: "POST",
        headers: this.getHeaders(credentials),
        body: JSON.stringify({
          name: file.name,
          parents: [folderId],
          mimeType: file.mimeType,
          content: file.content,
        }),
      },
    );
    if (!response.ok) throw new Error(`Google API error: ${response.status}`);
    return response.json();
  }

  private async listDriveFolder(folderId: string, credentials: Record<string, string>): Promise<unknown> {
    const response = await fetch(
      `https://www.googleapis.com/drive/v3/files?q='${folderId}'+in+parents`,
      { headers: this.getHeaders(credentials) },
    );
    if (!response.ok) throw new Error(`Google API error: ${response.status}`);
    return response.json();
  }
}
