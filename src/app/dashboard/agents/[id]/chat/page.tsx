import { notFound } from "next/navigation";
import { requireAuth } from "@/lib/auth";
import { prisma } from "@/server/db/client";
import { ChatPageClient } from "@/components/chat-page-client";

export const dynamic = "force-dynamic";

export default async function ChatPage({
  params,
}: {
  params: Promise<{ id: string }>;
}) {
  const session = await requireAuth();
  const { id } = await params;

  const agent = await prisma.agentInstance.findUnique({
    where: { id },
    include: {
      persona: true,
      workflowTemplate: true,
    },
  });

  if (!agent) notFound();

  if (
    session.user.role !== "ADMIN" &&
    agent.persona.ownerUserId !== session.user.id
  ) {
    notFound();
  }

  const conversations = await prisma.chatConversation.findMany({
    where: { agentInstanceId: id, userId: session.user.id },
    orderBy: { updatedAt: "desc" },
    select: { id: true, title: true, createdAt: true, updatedAt: true },
  });

  return (
    <div className="flex h-[calc(100vh-4rem)] -m-6">
      <ChatPageClient
        agentId={id}
        personaName={agent.persona.name}
        conversations={conversations.map((c) => ({
          ...c,
          createdAt: c.createdAt.toISOString(),
          updatedAt: c.updatedAt.toISOString(),
        }))}
      />
    </div>
  );
}
