import { AuthBoundary } from "@/features/auth/web-auth-provider";

export default function Layout({ children }: { children: React.ReactNode }) {
  return <AuthBoundary>{children}</AuthBoundary>;
}
