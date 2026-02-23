import { auth } from "@/lib/auth";
import { LandingContent } from "@/components/landing-content";

export default async function Home() {
  const session = await auth();
  return <LandingContent isLoggedIn={!!session?.user} />;
}
