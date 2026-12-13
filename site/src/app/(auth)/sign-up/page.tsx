import { AuthPage } from "@/components/auth/AuthPage";

export const metadata = { title: "Create an account" };

export default function SignUp() {
  return <AuthPage mode="sign-up" />;
}
