import { UsersDirectoryProvider } from "@/features/admin/users-panel";

export const instant = false;

export default function UsersLayout({ children }: { children: React.ReactNode }) {
  return <UsersDirectoryProvider>{children}</UsersDirectoryProvider>;
}
