/**
 * Validates a Slack config token by calling Slack's auth.test API.
 * Extracted into its own module for testability (can be mocked in tests).
 */
export async function validateSlackConfigToken(
  configToken: string,
): Promise<{ team_id: string; team: string }> {
  const response = await fetch("https://slack.com/api/auth.test", {
    method: "POST",
    headers: {
      Authorization: `Bearer ${configToken}`,
      "Content-Type": "application/json",
    },
  });

  const data = (await response.json()) as {
    ok: boolean;
    error?: string;
    team_id?: string;
    team?: string;
  };

  if (!data.ok) {
    throw new Error(data.error ?? "unknown_error");
  }

  return {
    team_id: data.team_id!,
    team: data.team!,
  };
}
