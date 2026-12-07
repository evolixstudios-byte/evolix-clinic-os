import { SignIn } from "../../../components/sign-in";
export default async function Page({searchParams}:{searchParams:Promise<{invalid?:string;activated?:string}>}) {
  const {invalid,activated}=await searchParams;
  return <SignIn platform invalid={Boolean(invalid)} activated={activated==="1"}/>;
}
