import { DefaultSession } from "next-auth";
import { Role } from "@/lib/roles";

declare module "next-auth" {
  interface Session {
    authenticated: boolean;
    user: {
      id: string;
      role: Role;
      status: "PENDING_VERIFICATION" | "ACTIVE" | "SUSPENDED" | "BLOCKED";
      musicianVerified: boolean | null;
    } & DefaultSession["user"];
  }

  interface User {
    role: Role;
    status: "PENDING_VERIFICATION" | "ACTIVE" | "SUSPENDED" | "BLOCKED";
    musicianVerified: boolean | null;
  }
}

declare module "next-auth/jwt" {
  interface JWT {
    id: string;
    role: Role;
    status: "PENDING_VERIFICATION" | "ACTIVE" | "SUSPENDED" | "BLOCKED";
    musicianVerified: boolean | null;
  }
}