import { ErrorScreen } from "@/components/ui/error-screen";

export const metadata = { title: "Page not found | Kadao", robots: { index: false, follow: false } };

export default function NotFound() {
  return <ErrorScreen title="Page not found">The link may be old or mistyped.</ErrorScreen>;
}
