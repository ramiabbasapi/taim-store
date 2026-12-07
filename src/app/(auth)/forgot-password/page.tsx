import { AuthForm } from "@/components/AuthForm";
import { requestReset } from "../actions";

export default function Page() { return <AuthForm mode="forgot" action={requestReset} />; }
