import { BaseAdapter, ToolDefinition } from "../base-adapter";

export class AsanaAdapter extends BaseAdapter {
  readonly name = "asana";

  private getHeaders(credentials: Record<string, string>) {
    return {
      Authorization: `Bearer ${credentials.accessToken}`,
      "Content-Type": "application/json",
    };
  }

  async healthCheck(credentials: Record<string, string>): Promise<boolean> {
    try {
      const response = await fetch("https://app.asana.com/api/1.0/users/me", {
        headers: this.getHeaders(credentials),
      });
      return response.ok;
    } catch {
      return false;
    }
  }

  async callTool(method: string, params: Record<string, unknown>, credentials?: Record<string, string>): Promise<unknown> {
    const creds = credentials ?? {};
    switch (method) {
      case "createTask":
        return this.createTask(
          params.projectId as string,
          params.data as Record<string, unknown>,
          creds,
        );
      case "updateTask":
        return this.updateTask(
          params.taskId as string,
          params.data as Record<string, unknown>,
          creds,
        );
      case "addComment":
        return this.addComment(params.taskId as string, params.text as string, creds);
      case "getProject":
        return this.getProject(params.projectId as string, creds);
      default:
        throw new Error(`Unknown method: ${method}`);
    }
  }

  getAvailableTools(): ToolDefinition[] {
    return [
      {
        name: "createTask",
        description: "Create a new task in an Asana project",
        inputSchema: {
          type: "object",
          properties: {
            projectId: { type: "string", description: "Project GID" },
            data: { type: "object", description: "Task data (name, notes, etc.)" },
          },
          required: ["projectId", "data"],
        },
      },
      {
        name: "updateTask",
        description: "Update an existing Asana task",
        inputSchema: {
          type: "object",
          properties: {
            taskId: { type: "string", description: "Task GID" },
            data: { type: "object", description: "Fields to update" },
          },
          required: ["taskId", "data"],
        },
      },
      {
        name: "addComment",
        description: "Add a comment to an Asana task",
        inputSchema: {
          type: "object",
          properties: {
            taskId: { type: "string", description: "Task GID" },
            text: { type: "string", description: "Comment text" },
          },
          required: ["taskId", "text"],
        },
      },
      {
        name: "getProject",
        description: "Get details of an Asana project",
        inputSchema: {
          type: "object",
          properties: {
            projectId: { type: "string", description: "Project GID" },
          },
          required: ["projectId"],
        },
      },
    ];
  }

  private async createTask(
    projectId: string,
    data: Record<string, unknown>,
    credentials: Record<string, string>,
  ): Promise<unknown> {
    const response = await fetch("https://app.asana.com/api/1.0/tasks", {
      method: "POST",
      headers: this.getHeaders(credentials),
      body: JSON.stringify({
        data: {
          ...data,
          projects: [projectId],
        },
      }),
    });
    if (!response.ok) throw new Error(`Asana API error: ${response.status}`);
    return response.json();
  }

  private async updateTask(
    taskId: string,
    data: Record<string, unknown>,
    credentials: Record<string, string>,
  ): Promise<unknown> {
    const response = await fetch(`https://app.asana.com/api/1.0/tasks/${taskId}`, {
      method: "PUT",
      headers: this.getHeaders(credentials),
      body: JSON.stringify({ data }),
    });
    if (!response.ok) throw new Error(`Asana API error: ${response.status}`);
    return response.json();
  }

  private async addComment(taskId: string, text: string, credentials: Record<string, string>): Promise<unknown> {
    const response = await fetch(
      `https://app.asana.com/api/1.0/tasks/${taskId}/stories`,
      {
        method: "POST",
        headers: this.getHeaders(credentials),
        body: JSON.stringify({ data: { text } }),
      },
    );
    if (!response.ok) throw new Error(`Asana API error: ${response.status}`);
    return response.json();
  }

  private async getProject(projectId: string, credentials: Record<string, string>): Promise<unknown> {
    const response = await fetch(
      `https://app.asana.com/api/1.0/projects/${projectId}`,
      { headers: this.getHeaders(credentials) },
    );
    if (!response.ok) throw new Error(`Asana API error: ${response.status}`);
    return response.json();
  }
}
