import { AuthForm } from "@/components/AuthForm";
import { signUp } from "../actions";

export default function Page() { return <AuthForm mode="register" action={signUp} />; }
