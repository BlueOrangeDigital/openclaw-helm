import NextAuth from "next-auth";
import type { DefaultSession, NextAuthConfig } from "next-auth";
import Google from "next-auth/providers/google";
import { PrismaAdapter } from "@auth/prisma-adapter";
import { prisma } from "@/server/db/client";

declare module "next-auth" {
  interface Session {
    user: {
      id: string;
      role: string;
    } & DefaultSession["user"];
  }
}

const ALLOWED_DOMAIN = "@blueorange.digital";

/**
 * Check if an email belongs to the allowed domain.
 */
export function isAllowedDomain(
  email: string | undefined | null
): boolean {
  if (!email) return false;
  return email.endsWith(ALLOWED_DOMAIN);
}

/**
 * NextAuth configuration using JWT strategy (avoids needing Account/Session tables).
 */
export const authConfig: NextAuthConfig = {
  adapter: PrismaAdapter(prisma),
  providers: [
    Google({
      clientId: process.env.GOOGLE_CLIENT_ID!,
      clientSecret: process.env.GOOGLE_CLIENT_SECRET!,
      authorization: {
        params: {
          scope: [
            "openid",
            "email",
            "profile",
            "https://www.googleapis.com/auth/drive",
            "https://www.googleapis.com/auth/documents",
            "https://www.googleapis.com/auth/spreadsheets",
            "https://www.googleapis.com/auth/analytics.readonly",
          ].join(" "),
          access_type: "offline",
          prompt: "consent",
        },
      },
    }),
  ],
  session: {
    strategy: "jwt",
  },
  callbacks: {
    signIn({ user }) {
      return isAllowedDomain(user.email);
    },
    async jwt({ token, user }) {
      if (user?.id) {
        const dbUser = await prisma.user.findUnique({
          where: { id: user.id },
          select: { role: true },
        });
        if (dbUser) {
          token.role = dbUser.role;
          token.id = user.id;
        }
      }
      return token;
    },
    session({ session, token }) {
      if (token && session.user) {
        session.user.id = token.id as string;
        session.user.role = token.role as string;
      }
      return session;
    },
  },
  // pages: {
  //   signIn: "/auth/signin",
  // },
};

const {
  handlers,
  auth,
  signIn,
  signOut,
} = NextAuth(authConfig);

export { handlers, auth, signIn, signOut };

/**
 * Custom error class with HTTP status code.
 */
class AuthError extends Error {
  status: number;
  constructor(message: string, status: number) {
    super(message);
    this.name = "AuthError";
    this.status = status;
  }
}

/**
 * Get the current session, or null if not authenticated.
 */
export async function getSession() {
  return await auth();
}

/**
 * Require authentication. Throws 401 if not authenticated.
 */
export async function requireAuth() {
  const session = await auth();
  if (!session) {
    throw new AuthError("Unauthorized", 401);
  }
  return session;
}

/**
 * Require a specific role. Throws 401 if not authenticated, 403 if wrong role.
 */
export async function requireRole(role: string) {
  const session = await requireAuth();
  if (session.user?.role !== role) {
    throw new AuthError("Forbidden", 403);
  }
  return session;
}

/**
 * Require one of several roles. Throws 401 if not authenticated, 403 if role not in list.
 */
export async function requireRoleOneOf(roles: string[]) {
  const session = await requireAuth();
  if (!roles.includes(session.user?.role ?? "")) {
    throw new AuthError("Forbidden", 403);
  }
  return session;
}
