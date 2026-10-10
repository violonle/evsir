import { AuthForm } from "../features/account/AuthForm";
import { SignalLoginFrame } from "../components/account/SignalLoginFrame";
import { pageMeta } from "../lib/seo";

export function meta() { return pageMeta({ title: "注册账户", path: "/sign-up", noindex: true }); }

export default function SignUpPage() {
  return <main className="sign-in-page evsir-auth"><SignalLoginFrame><AuthForm type="signup" /></SignalLoginFrame></main>;
}
