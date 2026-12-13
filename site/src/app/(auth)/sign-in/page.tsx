import { AuthPage } from "@/components/auth/AuthPage";

export const metadata = { title: "Sign in" };

export default function SignIn() {
  return <AuthPage mode="sign-in" />;
}
