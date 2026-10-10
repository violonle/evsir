import { AuthForm } from "../features/account/AuthForm";
import { SignalLoginFrame } from "../components/account/SignalLoginFrame";
import { pageMeta } from "../lib/seo";

export function meta() { return pageMeta({ title: "登录", path: "/sign-in", noindex: true }); }

export default function SignInPage() {
  return <main className="sign-in-page evsir-auth"><SignalLoginFrame><AuthForm type="signin" /></SignalLoginFrame></main>;
}
