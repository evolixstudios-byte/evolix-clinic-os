import { SignIn } from "../../../components/sign-in";
export default async function Page({searchParams}:{searchParams:Promise<{invalid?:string}>}) {return <SignIn invalid={Boolean((await searchParams).invalid)}/>;}
